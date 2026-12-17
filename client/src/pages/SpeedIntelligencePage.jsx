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
import { Gauge, RefreshCw, AlertTriangle, ArrowRightLeft, Radio } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { v9Api } from '../api/client.js';

export default function SpeedIntelligencePage() {
  const { activeCorridorId, corridors } = useAppStore();
  const [trafficAudit, setTrafficAudit] = useState(null);
  const [zoneData, setZoneData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [probingLive, setProbingLive] = useState(false);

  const activeCorridor = corridors.find((c) => c._id === activeCorridorId) || corridors[0];

  const loadData = async (corrId) => {
    if (!corrId) return;
    setLoading(true);
    try {
      const [aud, zn] = await Promise.all([
        v9Api.ruralTrafficCoverage({ corridorId: corrId }),
        v9Api.speedZones(corrId)
      ]);
      setTrafficAudit(aud.audit);
      setZoneData(zn);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeCorridor?._id) loadData(activeCorridor._id);
  }, [activeCorridor?._id]);

  const handleLiveRuralProbe = async () => {
    if (!activeCorridor?._id) return;
    setProbingLive(true);
    try {
      const res = await v9Api.ruralTrafficCoverage({ corridorId: activeCorridor._id, live: true });
      setTrafficAudit(res.audit);
    } finally {
      setProbingLive(false);
    }
  };

  const contZones = zoneData?.continuousSpeedZones || [];
  const transZones = zoneData?.transitionZones || [];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Gauge className="w-5 h-5 text-cyan-400" />
            <h1 className="text-lg font-bold text-slate-50">
              Module 1 — Rural Speed Intelligence &amp; Transition Zone Planner
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            PS1 Focus Area 1: Verifies actual rural TomTom probe coverage (displaying LIVE_TRAFFIC_UNAVAILABLE where absent), suppresses 100m speed oscillation into continuous speed zones, and plans settlement transition zones.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLiveRuralProbe}
          disabled={probingLive}
          className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${probingLive ? 'animate-spin' : ''}`} />
          <span>Run Live Rural TomTom Probe</span>
        </button>
      </div>

      {/* 6.1 Rural Traffic Coverage Verification Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Rural Segments Tested" value={trafficAudit?.segmentsTested ?? '—'} sub={trafficAudit?.provider || 'TomTom Flow v4'} />
        <StatCard
          label="Genuine Live Coverage"
          value={trafficAudit?.segmentsWithLiveCoverage ?? '—'}
          sub="Within 90m polyline snap gate"
          accent="text-emerald-300"
        />
        <StatCard
          label="Missing Rural Coverage"
          value={trafficAudit?.missingCoveragePct != null ? `${trafficAudit.missingCoveragePct}%` : '—'}
          sub={`${trafficAudit?.missingCoverageCount ?? 0} roads -> LIVE_TRAFFIC_UNAVAILABLE`}
          accent="text-amber-300"
        />
        <StatCard
          label="Continuous Speed Zones"
          value={contZones.length}
          sub={`${transZones.length} high-to-low transition zones`}
          accent="text-cyan-300"
        />
      </div>

      {/* Continuous Speed Zone Profile Chart (6.4) */}
      <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              Continuous Rural Speed Zones (Suppressing 100m Oscillation)
            </h2>
            <p className="text-[11px] text-slate-400">
              Adjacent 100m analysis segments are consolidated into driver-credible speed zones ({activeCorridor?.name}).
            </p>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
            CANDIDATE ADVISORY BENCHMARKS — NOT LEGAL SPEED LIMITS
          </span>
        </div>

        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={contZones}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="zoneCode" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} unit=" km/h" />
              <Tooltip
                contentStyle={{ backgroundColor: '#0B1220', borderColor: '#334155', fontSize: 12 }}
              />
              <Bar dataKey="recommendedZoneBenchmarkKmh" name="Candidate Benchmark (km/h)" fill="#06B6D4" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
          {contZones.slice(0, 9).map((z) => (
            <div key={z.zoneCode} className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5 space-y-0.5">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-cyan-300">{z.zoneCode}</span>
                <span className="font-mono font-bold text-emerald-300">{z.recommendedZoneBenchmarkKmh} km/h</span>
              </div>
              <div className="text-[11px] font-semibold text-slate-200">{z.label}</div>
              <div className="text-[10px] text-slate-400">
                km {z.chainageStartKm}–{z.chainageEndKm} ({z.lengthMetres} m · {z.segmentCodes.length} segs)
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* High-to-Low Speed Transition Zones (6.5) + Rural TomTom Verification Table (6.1) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
            <ArrowRightLeft className="w-4 h-4 text-amber-400" />
            <span>Candidate High-to-Low Speed Transition Zones ({transZones.length})</span>
          </h2>
          <p className="text-[11px] text-slate-400">
            Generated where candidate benchmark drops by &ge;15 km/h entering villages, schools, or intersections. Requires site SSD &amp; NHAI/PWD approval.
          </p>
          <div className="space-y-2 max-h-[340px] overflow-y-auto">
            {transZones.map((tz) => (
              <div key={tz.transitionCode} className="rounded-lg border border-slate-800 bg-[#0B1220] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-300">{tz.settlementName}</span>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30">
                    {tz.upstreamBenchmarkKmh} &rarr; {tz.downstreamBenchmarkKmh} km/h (-{tz.speedDropKmh})
                  </span>
                </div>
                <div className="text-[10px] font-mono text-slate-400">
                  Segments: {tz.upstreamSegmentCode} &rarr; {tz.downstreamSegmentCode} · Advance Warning Coord: [
                  {tz.advanceWarningCoordinate?.[1]?.toFixed(4)}, {tz.advanceWarningCoordinate?.[0]?.toFixed(4)}]
                </div>
                <div className="text-[11px] text-slate-300">
                  Review: {tz.candidateGatewayTreatments?.[0]}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
            <Radio className="w-4 h-4 text-emerald-400" />
            <span>Rural TomTom Traffic Coverage Verification Log</span>
          </h2>
          <p className="text-[11px] text-slate-400">
            Tests actual rural road classes (4-lane NH-332, bypassed settlement highway, village connectors, internal habitation roads, SH-58). Never fabricates missing rural speeds.
          </p>
          <div className="space-y-1.5 max-h-[340px] overflow-y-auto text-xs">
            {(trafficAudit?.probes || []).map((p, idx) => (
              <div key={idx} className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-200">{p.roadName || p.segmentCode}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {p.alignmentRole || p.roadClass}
                  </div>
                </div>
                <div className="text-right">
                  {p.trafficAvailable ? (
                    <>
                      <div className="font-mono font-bold text-emerald-300">
                        {p.currentSpeedKmh} km/h <span className="text-[10px] text-slate-400">(FF {p.freeFlowSpeedKmh})</span>
                      </div>
                      <div className="text-[9px] text-slate-400">Conf: {p.confidence ?? '—'}</div>
                    </>
                  ) : (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      LIVE_TRAFFIC_UNAVAILABLE
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, accent = 'text-slate-100' }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-3.5">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className={`text-xl font-bold font-mono mt-1 ${accent}`}>{value}</div>
      <div className="text-[10px] text-slate-500 mt-0.5">{sub}</div>
    </div>
  );
}
