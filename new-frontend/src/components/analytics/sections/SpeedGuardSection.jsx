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
  const [liveSgAnalytics, setLiveSgAnalytics] = useState(null);
  const [optimisingPatrol, setOptimisingPatrol] = useState(false);
  const [patrolError, setPatrolError] = useState(null);

  useEffect(() => {
    if (!backendLive || !isValidMongoObjectId(corridor.id)) return;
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

  const handleOptimisePatrol = async () => {
    if (!backendLive || !isValidMongoObjectId(corridor.id)) return;
    setOptimisingPatrol(true);
    setPatrolError(null);
    const res = await speedtwinApi.speedGuard.optimiseEnforcement({
      corridorId: corridor.id,
      patrolUnits: 3,
    });
    setOptimisingPatrol(false);
    if (!res.ok) {
      setPatrolError(res.error || 'Patrol optimisation failed (sign in as Engineer if required).');
      return;
    }
    setLivePatrolPlan(res.data?.plan || res.data?.enforcementPlan || res.data);
  };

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
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-wider text-[#5DF2BC] uppercase">
              <ShieldCheck className="h-4 w-4" />
              <span>SpeedGuard · Traffic Police &amp; Enforcement Intelligence</span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5FAFA]">
              Independent GPS Compliance &amp; Virtual Checkpoints · {corridor.code}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B7CCD1]">
              {participatingSampleDisclosure}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#03161D]/85 px-4 py-3 text-right tabular-nums">
            <div className="text-[10.5px] text-[#8FA8AE]">Independent valid journeys</div>
            <div className="mt-0.5 font-display text-2xl font-extrabold text-[#F5FAFA]">
              {independentJourneyCount}{' '}
              <span className="text-sm font-medium text-[#8FA8AE]">
                / {minRequiredJourneys} min
              </span>
            </div>
            <div className="mt-1 text-[10.5px] font-semibold text-[#FFB547]">
              {sufficientCoverage ? 'Coverage threshold met' : 'Insufficient coverage'}
            </div>
          </div>
        </div>

        {/* Strict Governance Banner: Aggregated Only, Zero Automated Fines */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#5DF2BC]/25 bg-[#5DF2BC]/[0.06] px-3.5 py-2.5 text-xs text-[#D6E6EA]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#5DF2BC]" />
          <div>
            <strong className="font-semibold text-[#F5FAFA]">
              Strict Privacy &amp; Non-Automated Enforcement Policy:
            </strong>{' '}
            SpeedGuard reports <strong>aggregated compliance patterns only</strong>. It never
            exposes individual private vehicle journeys, never tracks personal identities, and{' '}
            <strong>never performs automated fine or challan issuance</strong>. Enforcement
            decisions remain solely under authorised Tamil Nadu Traffic Police field verification.
          </div>
        </div>

        {/* Coverage Threshold Progress */}
        <div className="mt-4 border-t border-white/8 pt-4">
          <div className="flex items-center justify-between text-[11px] tabular-nums">
            <span className="text-[#9BB3B9]">
              Minimum threshold rule: ≥ {minRequiredJourneys} independent valid GPS journeys required
              before publishing observed V85 or compliance percentages
            </span>
            <span className="font-display font-bold text-[#E2EEF0]">{coverageRatio}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/8">
            <div
              className="h-full rounded-full bg-[#5DF2BC]"
              style={{ width: `${coverageRatio}%` }}
            />
          </div>
        </div>
      </section>

      {/* Conditional Rendering: Strict Coverage Gate */}
      {!sufficientCoverage || !observedSummary ? (
        <section className="rounded-2xl border border-white/12 bg-[#05202A]/90 p-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#FFB547]/30 bg-[#FFB547]/10 text-[#FFB547]">
              <Lock className="h-5 w-5" />
            </div>
            <div className="space-y-2">
              <h3 className="font-display text-base font-bold text-[#F5FAFA]">
                Insufficient independent SpeedGuard GPS journeys for {corridor.code}
              </h3>
              <p className="max-w-2xl text-sm leading-relaxed text-[#B7CCD1]">
                Currently{' '}
                <strong className="text-[#F5FAFA] tabular-nums">
                  {independentJourneyCount} independent valid journeys
                </strong>{' '}
                are available (minimum required:{' '}
                <strong className="text-[#F5FAFA] tabular-nums">{minRequiredJourneys}</strong>).
                Observed mean speed, median speed, V85 (85th-percentile operating speed), benchmark
                exceedance rate, verified posted limit compliance, recurring speeding hotspots, and
                before-and-after comparisons remain withheld until sufficient field observations are
                recorded.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#8FA8AE]">
                <span>Additional field GPS survey journeys required.</span>
                <span>·</span>
                <span>Demo Drive simulations are never counted as SpeedGuard evidence.</span>
              </div>
            </div>
          </div>

          {/* Transparent Schema Placeholders */}
          <div className="mt-6 grid grid-cols-1 gap-3 border-t border-white/8 pt-5 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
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
                className="rounded-xl border border-white/8 bg-[#03161D]/70 p-3.5"
              >
                <div className="text-[10.5px] text-[#8FA8AE]">{slot.label}</div>
                <div className="mt-1 font-display text-base font-bold text-[#7D989F]">
                  {slot.value}
                </div>
                <div className="mt-0.5 text-[10px] text-[#6B868E]">{slot.note}</div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* V10 Virtual Checkpoint Registry & Creation */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Virtual Checkpoint Section-Speed Pairs · {corridor.code}
            </h3>
            <p className="text-[11px] text-[#8FA8AE]">
              Validates entry/exit gate crossings and enforces minimum sample size before publishing
              average section speeds.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCpForm((v) => !v)}
            className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl bg-[#35DFC0] px-3 py-1.5 font-display text-xs font-bold text-[#031B23] hover:bg-[#5DF2BC] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create Virtual Checkpoint</span>
          </button>
        </div>

        {cpStatusMsg && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs ${
              cpStatusMsg.type === 'error'
                ? 'border-[#FF4D61]/40 bg-[#FF4D61]/10 text-[#FFB3BC]'
                : 'border-[#5DF2BC]/35 bg-[#5DF2BC]/10 text-[#A7F8DC]'
            }`}
          >
            {cpStatusMsg.text}
          </div>
        )}

        {showCpForm && (
          <form
            onSubmit={handleCreateCheckpoint}
            className="rounded-xl border border-[#5DF2BC]/30 bg-[#03161D]/90 p-4 space-y-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-[#A3B9BE] mb-1">Checkpoint Pair Name</label>
                <input
                  type="text"
                  required
                  value={cpName}
                  onChange={(e) => setCpName(e.target.value)}
                  placeholder="e.g., Gate E → Gate F (Market Stretch)"
                  className="st-focus-ring w-full rounded-lg border border-white/14 bg-[#021218] px-3 py-1.5 text-xs text-white placeholder-[#7D989F]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#A3B9BE] mb-1">Start – End (km)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.1"
                    value={cpStartKm}
                    onChange={(e) => setCpStartKm(e.target.value)}
                    className="st-focus-ring w-1/2 rounded-lg border border-white/14 bg-[#021218] px-2 py-1.5 text-xs text-white tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={cpEndKm}
                    onChange={(e) => setCpEndKm(e.target.value)}
                    className="st-focus-ring w-1/2 rounded-lg border border-white/14 bg-[#021218] px-2 py-1.5 text-xs text-white tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-[#A3B9BE] mb-1">
                  Verified Posted Limit (optional)
                </label>
                <input
                  type="number"
                  min={20}
                  max={100}
                  value={cpPostedLimit}
                  onChange={(e) => setCpPostedLimit(e.target.value)}
                  placeholder="Unverified if blank"
                  className="st-focus-ring w-full rounded-lg border border-white/14 bg-[#021218] px-2.5 py-1.5 text-xs text-white placeholder-[#7D989F] tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCpForm(false)}
                className="rounded-lg border border-white/12 px-3 py-1.5 text-xs text-[#9BB3B9] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#35DFC0] px-3.5 py-1.5 font-display text-xs font-bold text-[#031B23] hover:bg-[#5DF2BC] cursor-pointer"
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
              className="rounded-xl border border-white/10 bg-[#03161D]/78 p-4 space-y-2.5 tabular-nums"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-display text-sm font-bold text-[#F5FAFA]">{cp.name}</div>
                  <div className="text-[11px] text-[#8FA8AE]">
                    Km {cp.startKm.toFixed(1)} → {cp.endKm.toFixed(1)} ({cp.sectionLengthKm} km) ·
                    Posted limit:{' '}
                    {cp.verifiedPostedLimitKmh ? `${cp.verifiedPostedLimitKmh} km/h` : 'Unverified'}
                  </div>
                </div>
                <span className="rounded-md border border-[#FFB547]/35 bg-[#FFB547]/12 px-2 py-0.5 text-[10px] font-semibold text-[#FFD085]">
                  {cp.status === 'INSUFFICIENT_SAMPLE' ? 'Insufficient data' : 'Active'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg border border-white/8 bg-[#021218] p-2">
                  <div className="text-[10px] text-[#8FA8AE]">Valid Crossings</div>
                  <div className="font-display font-bold text-[#F5FAFA]">
                    {cp.validCrossingsCount} / {cp.minSampleRequired}
                  </div>
                </div>
                <div className="rounded-lg border border-white/8 bg-[#021218] p-2">
                  <div className="text-[10px] text-[#8FA8AE]">Rejected (Noise)</div>
                  <div className="font-display font-bold text-[#9BB3B9]">
                    {cp.rejectedCrossingsCount}
                  </div>
                </div>
                <div className="rounded-lg border border-white/8 bg-[#021218] p-2">
                  <div className="text-[10px] text-[#8FA8AE]">Section Speed</div>
                  <div className="font-display font-bold text-[#7D989F]">
                    {cp.avgSectionSpeedKmh !== null ? `${cp.avgSectionSpeedKmh} km/h` : 'Unavailable'}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Aggregated Speed Compliance Heatmap (Strict Insufficient-Data Cells) */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Navigation2 className="h-4 w-4 text-[#5DF2BC]" />
              <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                Aggregated Speed Compliance Heatmap · Road &amp; Time-Band Filters
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
              Cells with fewer than 5 independent observations are strictly suppressed as
              &ldquo;Insufficient data&rdquo;.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-[#8FA8AE]" />
            <select
              aria-label="Filter heatmap by time band"
              value={timeBandFilter}
              onChange={(e) => setTimeBandFilter(e.target.value)}
              className="st-focus-ring rounded-lg border border-white/12 bg-[#03141B] px-2.5 py-1 text-[11px] text-[#E2EEF0] cursor-pointer"
            >
              <option value="ALL">All Time Bands</option>
              {Array.from(new Set(activeHeatmapCells.map((c) => c.timeBand).filter(Boolean))).map(
                (tb) => (
                  <option key={tb} value={tb}>
                    {tb}
                  </option>
                )
              )}
              <option value="10:00–16:00">10:00–16:00 (Midday)</option>
              <option value="16:00–20:00">16:00–20:00 (Evening Peak)</option>
              <option value="20:00–06:00">20:00–06:00 (Night)</option>
            </select>
            <select
              aria-label="Filter heatmap by road stretch"
              value={segmentFilter}
              onChange={(e) => setSegmentFilter(e.target.value)}
              className="st-focus-ring rounded-lg border border-white/12 bg-[#03141B] px-2.5 py-1 text-[11px] text-[#E2EEF0] cursor-pointer"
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
                className="rounded-xl border border-white/10 bg-[#03161D]/80 p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-display font-bold text-[#F5FAFA]">{cell.segmentRange}</span>
                  <span className="text-[#8FA8AE]">{cell.timeBand}</span>
                </div>
                <div className="rounded-lg border border-dashed border-white/14 bg-[#021218] px-2.5 py-2 text-center">
                  <div className="font-display text-xs font-bold text-[#FFB547]">
                    {sufficient ? `${cell.compliancePct}% Compliant` : 'Insufficient data'}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#8FA8AE]">
                    {cell.observationCount} / {cell.minRequired} independent obs.
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Patrol Resource Planning & Side-by-Side Comparison */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#38BDF8]" />
              <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                Patrol Resource Planning &amp; Plan Comparison
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
              Advisory traffic patrol deployment prioritisation for manual verification &amp;
              visible presence (no automated citations).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {backendLive && isValidMongoObjectId(corridor.id) && (
              <button
                type="button"
                onClick={handleOptimisePatrol}
                disabled={optimisingPatrol}
                className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[#5DF2BC]/40 bg-[#5DF2BC]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[#5DF2BC] hover:bg-[#5DF2BC]/20 disabled:opacity-60 cursor-pointer"
              >
                <span>{optimisingPatrol ? 'Optimising...' : 'Run Backend Patrol Optimiser'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setComparePatrols((v) => !v)}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/14 bg-[#03161D] px-2.5 py-1.5 text-[11px] font-semibold text-[#D6E6EA] hover:border-[#5DF2BC]/45 hover:text-[#5DF2BC] cursor-pointer"
            >
              <GitCompare className="h-3.5 w-3.5" />
              <span>{comparePatrols ? 'Comparing Plan A vs Plan B' : 'Compare Plans'}</span>
            </button>
          </div>
        </div>

        {liveSgAnalytics && (
          <div className="rounded-xl border border-[#38BDF8]/25 bg-[#03161D]/80 px-3.5 py-2 text-[11px] text-[#CFE0E4]">
            <strong className="text-[#5DF2BC]">Live Backend SpeedGuard Analytics:</strong>{' '}
            {liveSgAnalytics.totalValidObservations ?? liveSgAnalytics.validObservationsCount ?? 0} valid observations ·{' '}
            {liveSgAnalytics.independentJourneysCount ?? 0} independent journeys · Status:{' '}
            <span className="font-mono">{liveSgAnalytics.status || 'CONNECTED'}</span>
          </div>
        )}

        {patrolError && (
          <div className="rounded-xl border border-[#FF4D61]/40 bg-[#FF4D61]/10 px-3 py-2 text-xs text-[#FFB3BC]">
            {patrolError}
          </div>
        )}

        {livePatrolPlan && (
          <div className="rounded-xl border border-[#5DF2BC]/35 bg-[#5DF2BC]/[0.06] p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-[#5DF2BC]">
                Connected Backend Patrol Plan ({livePatrolPlan.planCode || 'Optimised'})
              </span>
              <span className="text-[11px] text-[#CFE0E4] tabular-nums">
                {livePatrolPlan.patrolUnits ?? livePatrolPlan.selectedZones?.length ?? 3} Patrol Units
              </span>
            </div>
            <div className="text-[11px] text-[#E2EEF0]">
              Allocated segments:{' '}
              {(livePatrolPlan.allocations || livePatrolPlan.selectedZones || [])
                .slice(0, 6)
                .map((z) => z.segmentCode || z.zoneCode || z.name)
                .join(' · ') || 'Corridor-wide coverage'}
            </div>
          </div>
        )}

        <div className={`grid grid-cols-1 gap-3 ${comparePatrols ? 'md:grid-cols-2' : ''}`}>
          {(comparePatrols ? initialData.patrolPlans : initialData.patrolPlans.slice(0, 1)).map(
            (plan) => (
              <div
                key={plan.id}
                className="rounded-xl border border-white/10 bg-[#03161D]/78 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-[#F5FAFA]">{plan.name}</h4>
                  <span className="rounded-md border border-[#38BDF8]/35 bg-[#38BDF8]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#7DD3FC] tabular-nums">
                    {plan.patrolUnits} Patrol Units
                  </span>
                </div>
                <div className="text-[11px] text-[#B7CCD1]">
                  <strong className="text-[#E2EEF0]">Focus Window:</strong> {plan.focusWindow}
                </div>
                <div className="text-[11px] text-[#B7CCD1]">
                  <strong className="text-[#E2EEF0]">Priority Inspection Zones:</strong>{' '}
                  {plan.priorityZones.join(' · ')}
                </div>
                <div className="text-[11px] text-[#9BB3B9]">
                  <strong className="text-[#5DF2BC]">Method:</strong> {plan.enforcementMode}
                </div>
                <p className="border-t border-white/8 pt-2 text-[10.5px] text-[#8FA8AE]">
                  {plan.coverageNote}
                </p>
              </div>
            )
          )}
        </div>
      </section>

      {/* Governance Footnote */}
      <div className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-[#03161D]/60 px-4 py-3 text-xs text-[#9BB3B9]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5DF2BC]" />
        <span>
          Analytics never activates device GPS tracking. Volunteer SpeedGuard journeys are collected
          separately and aggregated with minimum-sample privacy and statistical coverage safeguards.
        </span>
      </div>
    </div>
  );
}
