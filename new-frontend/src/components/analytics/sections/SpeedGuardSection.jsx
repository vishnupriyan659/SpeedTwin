import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Info,
  Lock,
  Navigation2,
  BarChart3,
  Plus,
  Filter,
  ShieldAlert,
  GitCompare,
} from 'lucide-react';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import { buildPreviewSpeedGuardData } from '../../../services/previewFixtures.js';
import { isBackendConfigured, isValidMongoObjectId, speedtwinApi } from '../../../services/speedtwinApiClient.js';

export default function SpeedGuardSection({ analytics }) {
  const { speedGuard, corridor } = analytics;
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
    Math.round((independentJourneyCount / minRequiredJourneys) * 100)
  );

  // V10 Traffic Police Virtual Checkpoints, Heatmap & Patrol Plans
  const initialData = useMemo(
    () => buildPreviewSpeedGuardData(corridor.id, corridor.code),
    [corridor.id, corridor.code]
  );

  const [checkpointsByCorridor, setCheckpointsByCorridor] = useState({});
  const [liveHeatmapCells, setLiveHeatmapCells] = useState(null);
  const [livePatrolPlan, setLivePatrolPlan] = useState(null);

  useEffect(() => {
    if (!backendLive || !isValidMongoObjectId(corridor.id)) return;
    let active = true;
    Promise.all([
      speedtwinApi.speedGuard.checkpoints(corridor.id),
      speedtwinApi.speedGuard.heatmap(corridor.id),
    ]).then(([cpRes, hmRes]) => {
      if (!active) return;
      if (cpRes.ok) {
        const mappedCps = (cpRes.data?.checkpoints || []).map((c) => ({
          id: String(c._id),
          corridorId: String(c.corridorId),
          name: c.name || c.checkpointCode,
          startKm: Number(c.startChainageKm || 0),
          endKm: Number(c.endChainageKm || ((c.sectionDistanceMetres || 0) / 1000)),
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
        // Group into 10-segment display bands preserving exact k>=3 privacy suppression from backend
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
                      unSuppressed.reduce((a, c) => a + (c.exceedanceRatePct || 0), 0) / unSuppressed.length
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

  const checkpoints = checkpointsByCorridor[corridor.id] || (backendLive ? [] : initialData.checkpoints);
  const activeHeatmapCells = backendLive ? liveHeatmapCells || [] : initialData.heatmapCells;

  const [showCpForm, setShowCpForm] = useState(false);
  const [cpName, setCpName] = useState('');
  const [cpStartKm, setCpStartKm] = useState('2.0');
  const [cpEndKm, setCpEndKm] = useState('4.5');
  const [cpPostedLimit, setCpPostedLimit] = useState('');
  const [cpStatusMsg, setCpStatusMsg] = useState(null);

  const [timeBandFilter, setTimeBandFilter] = useState('ALL');
  const [segmentFilter, setSegmentFilter] = useState('ALL');
  const [comparePatrols, setComparePatrols] = useState(true);

  const filteredHeatmap = useMemo(() => {
    return activeHeatmapCells.filter((cell) => {
      if (timeBandFilter !== 'ALL' && cell.timeBand !== timeBandFilter) return false;
      if (segmentFilter !== 'ALL' && cell.segmentRange !== segmentFilter) return false;
      return true;
    });
  }, [activeHeatmapCells, timeBandFilter, segmentFilter]);

  const handleCreateCheckpoint = async (e) => {
    e.preventDefault();
    const startKm = Number(cpStartKm);
    const endKm = Number(cpEndKm);
    if (!cpName.trim() || !Number.isFinite(startKm) || !Number.isFinite(endKm) || endKm <= startKm) {
      setCpStatusMsg({ type: 'error', text: 'Enter a checkpoint name and valid start/end chainage (endKm > startKm).' });
      return;
    }

    const segs = analytics.segments || [];
    const entrySeg = segs.find((s) => s.startKm >= startKm) || segs[0];
    const exitSeg = [...segs].reverse().find((s) => s.endKm <= endKm) || segs[Math.min(segs.length - 1, (entrySeg?.segmentNumber || 1) + 4)];

    const payload = {
      corridorId: corridor.id,
      name: cpName.trim(),
      entrySegmentCode: entrySeg?.segmentCode,
      exitSegmentCode: exitSeg?.segmentCode !== entrySeg?.segmentCode ? exitSeg?.segmentCode : segs[Math.min(segs.length - 1, 3)]?.segmentCode,
      startKm,
      endKm,
      sectionLengthKm: Number((endKm - startKm).toFixed(2)),
      verifiedLimitOverrideKmh: cpPostedLimit ? Number(cpPostedLimit) : null,
      verifiedPostedLimitKmh: cpPostedLimit ? Number(cpPostedLimit) : null,
    };

    if (backendLive) {
      const res = await speedtwinApi.speedGuard.createCheckpoint(payload);
      if (!res.ok) {
        setCpStatusMsg({ type: 'error', text: res.error || 'Failed to create checkpoint on backend (sign in as Engineer/Police if required).' });
        return;
      }
      const c = res.data?.checkpoint || {};
      const created = {
        ...payload,
        id: String(c._id || `cp-live-${Date.now()}`),
        sectionLengthKm: Number(((c.sectionDistanceMetres || (endKm - startKm) * 1000) / 1000).toFixed(2)),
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
      setCpStatusMsg({ type: 'ok', text: `Virtual checkpoint "${created.name}" persisted in MongoDB (${c.checkpointCode || created.id}).` });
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
      setCpStatusMsg({
        type: 'info',
        text: 'Virtual checkpoint drafted in local preview mode. Connect V10 backend to collect live crossings.',
      });
    }

    setCpName('');
    setCpPostedLimit('');
    setShowCpForm(false);
  };

  return (
    <div className="space-y-5">
      {/* Header & Participating-Sample Governance Notice */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-wider text-[#C2F75B] uppercase">
              <ShieldCheck className="h-4 w-4" />
              <span>SpeedGuard · Traffic Police &amp; Enforcement Intelligence</span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5F5F3]">
              Independent GPS Compliance &amp; Virtual Checkpoints · {corridor.code}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B8BBC0]">
              {participatingSampleDisclosure}
            </p>
          </div>

          <div className="rounded-xl border border-[#393A3D] bg-[#232426] px-4 py-3 text-right tabular-nums">
            <div className="text-[10.5px] text-[#A1A5AC]">Independent valid journeys</div>
            <div className="mt-0.5 font-display text-2xl font-extrabold text-[#F5F5F3]">
              {independentJourneyCount}{' '}
              <span className="text-sm font-medium text-[#A1A5AC]">
                / {minRequiredJourneys} min
              </span>
            </div>
            <div className="mt-1 text-[10.5px] font-semibold text-[#FFB547]">
              {sufficientCoverage ? 'Coverage threshold met' : 'Insufficient coverage'}
            </div>
          </div>
        </div>

        {/* Strict Governance Banner: Aggregated Only, Zero Automated Fines */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#32D296]/35 bg-[#1C2D27] px-3.5 py-2.5 text-xs text-[#E3E4E5]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#32D296]" />
          <div>
            <strong className="font-semibold text-[#F5F5F3]">
              Strict Privacy &amp; Non-Automated Enforcement Policy:
            </strong>{' '}
            SpeedGuard reports <strong>aggregated compliance patterns only</strong>. It never
            exposes individual private vehicle journeys, never tracks personal identities, and{' '}
            <strong>never performs automated fine or challan issuance</strong>. Enforcement
            decisions remain solely under authorised Tamil Nadu Traffic Police field verification.
          </div>
        </div>

        {/* Coverage Threshold Progress */}
        <div className="mt-4 border-t border-[#393A3D] pt-4">
          <div className="flex items-center justify-between text-[11px] tabular-nums">
            <span className="text-[#B8BBC0]">
              Minimum threshold rule: ≥ {minRequiredJourneys} independent valid GPS journeys required
              before publishing observed V85 or compliance percentages
            </span>
            <span className="font-display font-bold text-[#E3E4E5]">{coverageRatio}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#1C1D1F]">
            <div
              className="h-full rounded-full bg-[#C2F75B]"
              style={{ width: `${coverageRatio}%` }}
            />
          </div>
        </div>
      </section>

      {/* Conditional Rendering: Strict Coverage Gate */}
      {!sufficientCoverage || !observedSummary ? (
        <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#FFB547]/35 bg-[#2E281C] text-[#FFB547]">
              <Lock className="h-5 w-5" />
            </div>
            <div className="space-y-2">
              <h3 className="font-display text-base font-bold text-[#F5F5F3]">
                Insufficient independent SpeedGuard GPS journeys for {corridor.code}
              </h3>
              <p className="max-w-2xl text-sm leading-relaxed text-[#B8BBC0]">
                Currently{' '}
                <strong className="text-[#F5F5F3] tabular-nums">
                  {independentJourneyCount} independent valid journeys
                </strong>{' '}
                are available (minimum required:{' '}
                <strong className="text-[#F5F5F3] tabular-nums">{minRequiredJourneys}</strong>).
                Observed mean speed, median speed, V85 (85th-percentile operating speed), benchmark
                exceedance rate, verified posted limit compliance, recurring speeding hotspots, and
                before-and-after comparisons remain withheld until sufficient field observations are
                recorded.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#A1A5AC]">
                <span>Additional field GPS survey journeys required.</span>
                <span>·</span>
                <span>Demo Drive simulations are never counted as SpeedGuard evidence.</span>
              </div>
            </div>
          </div>

          {/* Transparent Schema Placeholders */}
          <div className="mt-6 grid grid-cols-1 gap-3 border-t border-[#393A3D] pt-5 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
            {[
              { label: 'Observed Mean Speed', value: 'Unavailable', note: 'Requires ≥ 3 journeys' },
              { label: 'Observed Median / V85', value: 'Unavailable', note: 'Requires ≥ 3 journeys' },
              {
                label: 'Exceeding Prelim. Benchmark',
                value: 'Unavailable',
                note: 'Suppressed below threshold',
              },
              {
                label: 'Exceeding Verified Posted Limit',
                value: 'Unavailable',
                note: 'Requires verified signage + GPS',
              },
            ].map((slot) => (
              <div
                key={slot.label}
                className="rounded-xl border border-[#393A3D] bg-[#232426] p-3.5"
              >
                <div className="text-[10.5px] text-[#A1A5AC]">{slot.label}</div>
                <div className="mt-1 font-display text-base font-bold text-[#B8BBC0]">
                  {slot.value}
                </div>
                <div className="mt-0.5 text-[10px] text-[#797D84]">{slot.note}</div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* V10 Virtual Checkpoint Registry & Creation */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#393A3D] pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Virtual Checkpoint Section-Speed Pairs · {corridor.code}
            </h3>
            <p className="text-[11px] text-[#A1A5AC]">
              Validates entry/exit gate crossings and enforces minimum sample size before publishing
              average section speeds.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCpForm((v) => !v)}
            className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl bg-[#C2F75B] px-3 py-1.5 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create Virtual Checkpoint</span>
          </button>
        </div>

        {cpStatusMsg && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs ${
              cpStatusMsg.type === 'error'
                ? 'border-[#FF5267]/45 bg-[#2F1D21] text-[#FFA3AE]'
                : 'border-[#32D296]/40 bg-[#1C2D27] text-[#8AF0C5]'
            }`}
          >
            {cpStatusMsg.text}
          </div>
        )}

        {showCpForm && (
          <form
            onSubmit={handleCreateCheckpoint}
            className="rounded-xl border border-[#C2F75B]/40 bg-[#232426] p-4 space-y-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-[#B8BBC0] mb-1">Checkpoint Pair Name</label>
                <input
                  type="text"
                  required
                  value={cpName}
                  onChange={(e) => setCpName(e.target.value)}
                  placeholder="e.g., Gate E → Gate F (Market Stretch)"
                  className="st-focus-ring w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-3 py-1.5 text-xs text-[#F5F5F3] placeholder-[#797D84]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#B8BBC0] mb-1">Start – End (km)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.1"
                    value={cpStartKm}
                    onChange={(e) => setCpStartKm(e.target.value)}
                    className="st-focus-ring w-1/2 rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1.5 text-xs text-[#F5F5F3] tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={cpEndKm}
                    onChange={(e) => setCpEndKm(e.target.value)}
                    className="st-focus-ring w-1/2 rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1.5 text-xs text-[#F5F5F3] tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-[#B8BBC0] mb-1">
                  Verified Posted Limit (optional)
                </label>
                <input
                  type="number"
                  min={20}
                  max={100}
                  value={cpPostedLimit}
                  onChange={(e) => setCpPostedLimit(e.target.value)}
                  placeholder="Unverified if blank"
                  className="st-focus-ring w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1.5 text-xs text-[#F5F5F3] placeholder-[#797D84] tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCpForm(false)}
                className="rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-3 py-1.5 text-xs text-[#B8BBC0] hover:text-[#F5F5F3] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#C2F75B] px-3.5 py-1.5 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] cursor-pointer"
              >
                Register Checkpoint
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {checkpoints.map((cp) => (
            <div
              key={cp.id}
              className="rounded-xl border border-[#393A3D] bg-[#232426] p-4 space-y-2.5 tabular-nums"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-display text-sm font-bold text-[#F5F5F3]">{cp.name}</div>
                  <div className="text-[11px] text-[#A1A5AC]">
                    Km {cp.startKm.toFixed(1)} → {cp.endKm.toFixed(1)} ({cp.sectionLengthKm} km) ·
                    Posted limit:{' '}
                    {cp.verifiedPostedLimitKmh ? `${cp.verifiedPostedLimitKmh} km/h` : 'Unverified'}
                  </div>
                </div>
                <span className="rounded-md border border-[#FFB547]/40 bg-[#2E281C] px-2 py-0.5 text-[10px] font-semibold text-[#FFD085]">
                  {cp.status === 'INSUFFICIENT_SAMPLE' ? 'Insufficient data' : 'Active'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg border border-[#393A3D] bg-[#1C1D1F] p-2">
                  <div className="text-[10px] text-[#A1A5AC]">Valid Crossings</div>
                  <div className="font-display font-bold text-[#F5F5F3]">
                    {cp.validCrossingsCount} / {cp.minSampleRequired}
                  </div>
                </div>
                <div className="rounded-lg border border-[#393A3D] bg-[#1C1D1F] p-2">
                  <div className="text-[10px] text-[#A1A5AC]">Rejected (Noise)</div>
                  <div className="font-display font-bold text-[#B8BBC0]">
                    {cp.rejectedCrossingsCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[#393A3D] bg-[#1C1D1F] p-2">
                  <div className="text-[10px] text-[#A1A5AC]">Section Speed</div>
                  <div className="font-display font-bold text-[#A1A5AC]">
                    {cp.avgSectionSpeedKmh !== null ? `${cp.avgSectionSpeedKmh} km/h` : 'Unavailable'}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Aggregated Speed Compliance Heatmap (Strict Insufficient-Data Cells) */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#393A3D] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Navigation2 className="h-4 w-4 text-[#C2F75B]" />
              <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
                Aggregated Speed Compliance Heatmap · Road &amp; Time-Band Filters
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[#A1A5AC]">
              Cells with fewer than 5 independent observations are strictly suppressed as
              &ldquo;Insufficient data&rdquo;.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-[#A1A5AC]" />
            <select
              aria-label="Filter heatmap by time band"
              value={timeBandFilter}
              onChange={(e) => setTimeBandFilter(e.target.value)}
              className="st-focus-ring rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1 text-[11px] text-[#E3E4E5] cursor-pointer"
            >
              <option value="ALL">All Time Bands</option>
              <option value="06:00–10:00">06:00–10:00 (Morning Peak)</option>
              <option value="10:00–16:00">10:00–16:00 (Midday)</option>
              <option value="16:00–20:00">16:00–20:00 (Evening Peak)</option>
              <option value="20:00–06:00">20:00–06:00 (Night)</option>
            </select>
            <select
              aria-label="Filter heatmap by road stretch"
              value={segmentFilter}
              onChange={(e) => setSegmentFilter(e.target.value)}
              className="st-focus-ring rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1 text-[11px] text-[#E3E4E5] cursor-pointer"
            >
              <option value="ALL">All Road Stretches</option>
              {initialData.heatmapCells.map((c) => (
                <option key={c.id} value={c.segmentRange}>
                  {c.segmentRange}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5 tabular-nums">
          {filteredHeatmap.map((cell) => {
            const sufficient = cell.observationCount >= cell.minRequired && cell.compliancePct !== null;
            return (
              <div
                key={cell.id}
                className="rounded-xl border border-[#393A3D] bg-[#232426] p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-display font-bold text-[#F5F5F3]">{cell.segmentRange}</span>
                  <span className="text-[#A1A5AC]">{cell.timeBand}</span>
                </div>
                <div className="rounded-lg border border-dashed border-[#484A4E] bg-[#1C1D1F] px-2.5 py-2 text-center">
                  <div className="font-display text-xs font-bold text-[#FFB547]">
                    {sufficient ? `${cell.compliancePct}% Compliant` : 'Insufficient data'}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#A1A5AC]">
                    {cell.observationCount} / {cell.minRequired} independent obs.
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Patrol Resource Planning & Side-by-Side Comparison */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#393A3D] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#38BDF8]" />
              <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
                Patrol Resource Planning &amp; Plan Comparison
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[#A1A5AC]">
              Advisory traffic patrol deployment prioritisation for manual verification &amp;
              visible presence (no automated citations).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setComparePatrols((v) => !v)}
            className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[#484A4E] bg-[#232426] px-2.5 py-1.5 text-[11px] font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/55 hover:text-[#C2F75B] cursor-pointer"
          >
            <GitCompare className="h-3.5 w-3.5" />
            <span>{comparePatrols ? 'Comparing Plan A vs Plan B' : 'Compare Plans'}</span>
          </button>
        </div>

        <div className={`grid grid-cols-1 gap-3 ${comparePatrols ? 'md:grid-cols-2' : ''}`}>
          {(comparePatrols ? initialData.patrolPlans : initialData.patrolPlans.slice(0, 1)).map(
            (plan) => (
              <div
                key={plan.id}
                className="rounded-xl border border-[#393A3D] bg-[#232426] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-[#F5F5F3]">{plan.name}</h4>
                  <span className="rounded-md border border-[#38BDF8]/40 bg-[#1E2A32] px-2 py-0.5 text-[10.5px] font-semibold text-[#7DD3FC] tabular-nums">
                    {plan.patrolUnits} Patrol Units
                  </span>
                </div>
                <div className="text-[11px] text-[#B8BBC0]">
                  <strong className="text-[#E3E4E5]">Focus Window:</strong> {plan.focusWindow}
                </div>
                <div className="text-[11px] text-[#B8BBC0]">
                  <strong className="text-[#E3E4E5]">Priority Inspection Zones:</strong>{' '}
                  {plan.priorityZones.join(' · ')}
                </div>
                <div className="text-[11px] text-[#B8BBC0]">
                  <strong className="text-[#C2F75B]">Method:</strong> {plan.enforcementMode}
                </div>
                <p className="border-t border-[#393A3D] pt-2 text-[10.5px] text-[#A1A5AC]">
                  {plan.coverageNote}
                </p>
              </div>
            )
          )}
        </div>
      </section>

      {/* Governance Footnote */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#393A3D] bg-[#232426] px-4 py-3 text-xs text-[#B8BBC0]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2F75B]" />
        <span>
          Analytics never activates device GPS tracking. Volunteer SpeedGuard journeys are collected
          separately and aggregated with minimum-sample privacy and statistical coverage safeguards.
        </span>
      </div>
    </div>
  );
}
