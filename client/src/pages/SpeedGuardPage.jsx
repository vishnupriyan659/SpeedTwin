import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer
} from 'recharts';
import {
  ShieldCheck,
  MapPin,
  DownloadCloud,
  WifiOff,
  Play,
  Users,
  Trash2
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { v9Api } from '../api/client.js';
import {
  saveOfflineCorridorPack,
  listOfflineCorridorPacks,
  deleteOfflineCorridorPack,
  lookupOfflineRuralAdvisory
} from '../utils/offlineSafetyDb.js';

export default function SpeedGuardPage() {
  const { activeCorridorId, corridors, mapBundle } = useAppStore();
  const activeCorridor = corridors.find((c) => c._id === activeCorridorId) || corridors[0];
  const segments = mapBundle?.segments || [];

  const [checkpoints, setCheckpoints] = useState([]);
  const [analyticsBundle, setAnalyticsBundle] = useState(null);
  const [cpForm, setCpForm] = useState({
    name: 'Koliyanur – Valavanur School Approach Section',
    entrySegmentCode: '',
    exitSegmentCode: '',
    verifiedLimitOverrideKmh: 50
  });
  const [creatingCp, setCreatingCp] = useState(false);
  const [traversalResult, setTraversalResult] = useState(null);

  // Enforcement Resource Optimiser state
  const [teams, setTeams] = useState(3);
  const [shiftHours, setShiftHours] = useState(8);
  const [enfResult, setEnfResult] = useState(null);
  const [optimising, setOptimising] = useState(false);

  // Offline Rural Safety Mode (IndexedDB) state
  const [offlinePacks, setOfflinePacks] = useState([]);
  const [offlineTestAdvisory, setOfflineTestAdvisory] = useState(null);
  const [savingOffline, setSavingOffline] = useState(false);

  useEffect(() => {
    if (segments.length >= 6 && !cpForm.entrySegmentCode) {
      setCpForm((f) => ({
        ...f,
        entrySegmentCode: segments[10]?.segmentCode || segments[0].segmentCode,
        exitSegmentCode: segments[15]?.segmentCode || segments[4].segmentCode
      }));
    }
  }, [segments, cpForm.entrySegmentCode]);

  const loadSpeedGuard = async () => {
    if (!activeCorridor?._id) return;
    const [cps, ana, saved] = await Promise.all([
      v9Api.listCheckpoints({ corridorId: activeCorridor._id }).catch(() => ({ checkpoints: [] })),
      v9Api.complianceAnalytics(activeCorridor._id).catch(() => null),
      listOfflineCorridorPacks().catch(() => [])
    ]);
    setCheckpoints(cps.checkpoints || []);
    setAnalyticsBundle(ana);
    setOfflinePacks(saved);
  };

  useEffect(() => {
    loadSpeedGuard();
  }, [activeCorridor?._id]);

  const handleCreateCheckpoint = async (e) => {
    e.preventDefault();
    if (!activeCorridor?._id) return;
    setCreatingCp(true);
    try {
      await v9Api.createCheckpoint({
        corridorId: activeCorridor._id,
        ...cpForm,
        verifiedLimitOverrideKmh: cpForm.verifiedLimitOverrideKmh ? Number(cpForm.verifiedLimitOverrideKmh) : null
      });
      await loadSpeedGuard();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setCreatingCp(false);
    }
  };

  // Labelled SYNTHETIC_DEMO checkpoint traversal replay (never enters real analytics!)
  const runDemoCheckpointReplay = async (cp, simulateOverspeed = true) => {
    const coords = cp.routeGeometry?.coordinates || [];
    if (coords.length < 2) return;
    const targetSpeedKmh = simulateOverspeed ? 64 : 44;
    const durationSec = (cp.sectionDistanceMetres / (targetSpeedKmh / 3.6));
    const t0 = Date.now() - Math.round(durationSec * 1000);
    const stepMs = (durationSec * 1000) / Math.max(1, coords.length - 1);

    const gpsPoints = coords.map((c, idx) => ({
      longitude: c[0],
      latitude: c[1],
      timestamp: Math.round(t0 + idx * stepMs),
      accuracyMetres: 11,
      matchStatus: 'MATCHED'
    }));

    const res = await v9Api.evaluateCheckpoint(cp._id, {
      journeyId: `SYNTH-DEMO-${Date.now().toString(36)}`,
      gpsPoints,
      provenanceMode: 'SYNTHETIC_DEMO'
    });
    setTraversalResult(res.observation);
  };

  const handleOptimiseEnforcement = async () => {
    if (!activeCorridor?._id) return;
    setOptimising(true);
    try {
      const res = await v9Api.optimiseEnforcement({
        corridorId: activeCorridor._id,
        availableTeams: Number(teams),
        availableHoursPerShift: Number(shiftHours)
      });
      setEnfResult(res);
    } finally {
      setOptimising(false);
    }
  };

  const handleDownloadOfflinePack = async () => {
    if (!activeCorridor?._id) return;
    setSavingOffline(true);
    try {
      const res = await v9Api.offlinePack(activeCorridor._id);
      await saveOfflineCorridorPack(res.offlinePack);
      const updated = await listOfflineCorridorPacks();
      setOfflinePacks(updated);
      const sampleCoord = segments[0]?.centroid?.coordinates || [79.546, 11.926];
      const adv = await lookupOfflineRuralAdvisory(sampleCoord[1], sampleCoord[0]);
      setOfflineTestAdvisory(adv);
    } finally {
      setSavingOffline(false);
    }
  };

  const ana = analyticsBundle?.analytics;
  const enfChartData = enfResult
    ? [
        { strategy: 'SpeedGuard Optimal', utility: enfResult.plan?.baselineComparisons?.speedGuardOptimal || 0 },
        { strategy: 'Highest Speeding', utility: enfResult.plan?.baselineComparisons?.highestObservedSpeedingBaseline || 0 },
        { strategy: 'Highest Infra Risk', utility: enfResult.plan?.baselineComparisons?.highestInfrastructureRiskBaseline || 0 },
        { strategy: 'Uniform Patrols', utility: enfResult.plan?.baselineComparisons?.uniformAllocationBaseline || 0 }
      ]
    : [];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-cyan-400" />
            <h1 className="text-lg font-bold text-slate-50">
              Module 3 — SpeedGuard Virtual Checkpoints, Patrol Optimiser &amp; Offline Rural Safety
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            PS1 Focus Area 3: Voluntary smartphone average-speed monitoring (not certified enforcement fines), independent-journey compliance analytics, patrol beat optimisation, and IndexedDB offline safety packs.
          </p>
        </div>
      </div>

      {/* Compliance Analytics Summary (8.5) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Metric label="Independent Real Journeys" value={ana?.independentJourneyCount ?? 0} sub={`Synthetic excluded: ${ana?.syntheticObservationsExcluded ?? 0}`} />
        <Metric label="85th Percentile Speed" value={ana?.v85ObservedSpeedKmh != null ? `${ana.v85ObservedSpeedKmh} km/h` : 'INSUFFICIENT_SAMPLE'} sub="Requires >= 3 distinct journeys" />
        <Metric label="Sampling Coverage" value={`${ana?.samplingCoveragePct ?? 0}%`} sub="Unobserved shown neutral grey" />
        <Metric label="Cached Offline Corridors" value={offlinePacks.length} sub="IndexedDB ODbL offline packs" />
      </div>

      {/* 8.3 Virtual Average-Speed Checkpoints + 8.7 Enforcement Resource Optimiser */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-amber-400" />
            <span>Virtual Average-Speed Checkpoints (Distance / Elapsed Time)</span>
          </h2>

          <form onSubmit={handleCreateCheckpoint} className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={cpForm.name}
              onChange={(e) => setCpForm((f) => ({ ...f, name: e.target.value }))}
              className="col-span-2 bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs"
              placeholder="Checkpoint Section Name"
            />
            <select
              value={cpForm.entrySegmentCode}
              onChange={(e) => setCpForm((f) => ({ ...f, entrySegmentCode: e.target.value }))}
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs"
            >
              {segments.map((s) => (
                <option key={s._id} value={s.segmentCode}>Entry: {s.segmentCode}</option>
              ))}
            </select>
            <select
              value={cpForm.exitSegmentCode}
              onChange={(e) => setCpForm((f) => ({ ...f, exitSegmentCode: e.target.value }))}
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs"
            >
              {segments.map((s) => (
                <option key={s._id} value={s.segmentCode}>Exit: {s.segmentCode}</option>
              ))}
            </select>
            <input
              type="number"
              value={cpForm.verifiedLimitOverrideKmh}
              onChange={(e) => setCpForm((f) => ({ ...f, verifiedLimitOverrideKmh: e.target.value }))}
              placeholder="Verified Limit (km/h)"
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs"
            />
            <button
              type="submit"
              disabled={creatingCp}
              className="rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold py-1.5"
            >
              {creatingCp ? 'Creating...' : 'Create Virtual Section'}
            </button>
          </form>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {checkpoints.map((cp) => (
              <div key={cp._id} className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-100">{cp.name}</span>
                  <span className="font-mono text-[10px] text-cyan-300">{cp.sectionDistanceMetres} m</span>
                </div>
                <div className="text-[10px] text-slate-400">
                  {cp.entrySegmentCode} &rarr; {cp.exitSegmentCode} · Verified Limit:{' '}
                  {cp.applicableVerifiedSpeedLimitKmh != null ? `${cp.applicableVerifiedSpeedLimitKmh} km/h` : 'Variable / Advisory'}
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => runDemoCheckpointReplay(cp, true)}
                    className="px-2 py-1 rounded bg-purple-600/25 border border-purple-400/50 text-purple-200 text-[10px] font-semibold inline-flex items-center gap-1"
                  >
                    <Play className="w-3 h-3" /> Labelled Demo Traversal (64 km/h)
                  </button>
                  <button
                    type="button"
                    onClick={() => runDemoCheckpointReplay(cp, false)}
                    className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px]"
                  >
                    Compliant Demo (44 km/h)
                  </button>
                </div>
              </div>
            ))}
          </div>

          {traversalResult && (
            <div className="rounded-lg border border-purple-500/40 bg-purple-950/20 p-2.5 space-y-1 text-[11px]">
              <div className="font-bold text-purple-200">
                [{traversalResult.provenanceMode}] Avg Speed: {traversalResult.averageSpeedKmh} km/h ({traversalResult.distanceTravelledMetres}m / {traversalResult.elapsedTimeSeconds}s)
              </div>
              <div className="text-slate-200">
                Status: <strong>{traversalResult.complianceStatus}</strong> · Quality Gate:{' '}
                {traversalResult.qualityValidation?.validForAnalytics ? 'PASSED' : 'REJECTED'}
              </div>
            </div>
          )}
        </div>

        {/* 8.7 Enforcement Resource Optimiser */}
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-emerald-400" />
            <span>Enforcement &amp; Patrol Resource Optimiser vs 3 Baselines</span>
          </h2>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="text-[10px] text-slate-400 block">Monitoring Teams</label>
              <input
                type="number"
                min={1}
                max={12}
                value={teams}
                onChange={(e) => setTeams(e.target.value)}
                className="w-24 bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block">Hours / Shift</label>
              <input
                type="number"
                min={2}
                max={24}
                value={shiftHours}
                onChange={(e) => setShiftHours(e.target.value)}
                className="w-24 bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={handleOptimiseEnforcement}
              disabled={optimising}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
            >
              {optimising ? 'Allocating...' : 'Optimise Patrol Beats'}
            </button>
          </div>

          {enfResult && (
            <>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={enfChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="strategy" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#0B1220', borderColor: '#334155', fontSize: 11 }} />
                    <Bar dataKey="utility" name="Confidence-Weighted Safety Utility" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {(enfResult.proposed?.allocations || []).map((a) => (
                  <div key={a.segmentCode} className="rounded border border-slate-800 bg-[#0B1220] p-2 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-bold text-emerald-300">{a.assignedTeam}</span> &rarr;{' '}
                      <strong>{a.segmentCode}</strong> (km {a.chainageKm} · {a.primaryContext})
                    </div>
                    <span className="text-[10px] font-mono text-amber-300">{a.recommendedDeploymentMode}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 8.8 Offline Rural Safety Mode (IndexedDB) */}
      <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
              <WifiOff className="w-4 h-4 text-cyan-400" />
              <span>Offline Rural Safety Mode (IndexedDB Corridor Cache)</span>
            </h2>
            <p className="text-[11px] text-slate-400">
              Downloads ODbL road geometry, verified limits &amp; candidate hazard zones for active foreground browser navigation during rural cellular dropouts (excludes restricted proprietary tiles).
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadOfflinePack}
            disabled={savingOffline}
            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold inline-flex items-center gap-1.5"
          >
            <DownloadCloud className="w-3.5 h-3.5" />
            <span>{savingOffline ? 'Caching to IndexedDB...' : 'Download Active Corridor Offline Pack'}</span>
          </button>
        </div>

        {offlinePacks.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {offlinePacks.map((p) => (
              <div key={p.corridorId} className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-100">{p.corridorName}</div>
                  <div className="text-[10px] text-slate-400">
                    {p.segmentCount} segments · {p.transitionCount} transitions · Cached {new Date(p.downloadedAt).toLocaleTimeString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteOfflineCorridorPack(p.corridorId);
                    setOfflinePacks(await listOfflineCorridorPacks());
                  }}
                  className="p-1.5 text-slate-400 hover:text-red-400"
                  title="Remove offline pack"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {offlineTestAdvisory && (
          <div className="rounded border border-cyan-500/35 bg-cyan-950/20 px-3 py-2 text-[11px] text-cyan-200">
            Verified Local IndexedDB Lookup: Segment <strong>{offlineTestAdvisory.segmentCode}</strong> ({offlineTestAdvisory.primaryContext}) &rarr; Advisory Benchmark{' '}
            <strong>{offlineTestAdvisory.advisoryBenchmarkKmh} km/h</strong>
          </div>
        )}
      </div>
    </div>
  );
}

function Metric({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-3.5">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="text-lg font-bold font-mono text-slate-100 mt-1">{value}</div>
      <div className="text-[10px] text-slate-500 mt-0.5">{sub}</div>
    </div>
  );
}
