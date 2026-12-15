import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Sparkles, ShieldCheck, AlertCircle, Layers, Compass, ArrowUpRight } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { corridorApi } from '../api/client.js';
import CorridorMap from '../components/CorridorMap.jsx';
import SegmentInspectorDrawer from '../components/SegmentInspectorDrawer.jsx';
import { DECISION_META, formatContextLabel } from '../utils/formatters.js';

export default function DashboardPage() {
  const {
    mapBundle,
    loadingBundle,
    selectedSegmentId,
    setSelectedSegmentId,
    fetchMapBundle,
    fetchCorridors,
    setBusyMessage
  } = useAppStore();

  const [decisionFilter, setDecisionFilter] = useState('ALL');
  const [searchText, setSearchText] = useState('');

  const corridor = mapBundle?.corridor;
  const segments = mapBundle?.segments || [];
  const safetyZones = mapBundle?.safetyZones || [];
  const poiOverlays = mapBundle?.poiOverlays || {};

  const filteredSegments = useMemo(() => {
    return segments
      .filter((s) => {
        if (decisionFilter !== 'ALL' && s.quickSummary?.decisionClass !== decisionFilter) {
          return false;
        }
        if (searchText.trim()) {
          const q = searchText.toLowerCase();
          return (
            s.segmentCode.toLowerCase().includes(q) ||
            (s.primaryContext || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort(
        (a, b) =>
          (b.quickSummary?.safetyPriorityScore ?? -1) -
          (a.quickSummary?.safetyPriorityScore ?? -1)
      );
  }, [segments, decisionFilter, searchText]);

  const topFlaggedSeg = useMemo(() => {
    if (segments.length === 0) return null;
    return [...segments].sort(
      (a, b) =>
        (b.quickSummary?.safetyPriorityScore ?? -1) -
        (a.quickSummary?.safetyPriorityScore ?? -1)
    )[0];
  }, [segments]);

  const handleReanalyse = async () => {
    if (!corridor) return;
    setBusyMessage('Running 18-stage corridor pipeline & Monte Carlo uncertainty engine...');
    try {
      await corridorApi.analyse(corridor._id);
      await fetchCorridors(corridor._id);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSyntheticToggle = async () => {
    if (!corridor) return;
    const isSynth = corridor.provenanceMode === 'SYNTHETIC_DEMO';
    setBusyMessage(
      isSynth
        ? 'Clearing synthetic speed probes & restoring real-data Tier...'
        : 'Generating clearly labelled SYNTHETIC demo probes & recalculating speed fusion...'
    );
    try {
      await corridorApi.toggleSyntheticDemo(corridor._id, isSynth ? 'clear' : 'enable');
      await fetchCorridors(corridor._id);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setBusyMessage(null);
    }
  };

  if (!corridor && loadingBundle) {
    return (
      <div className="py-16 text-center text-sm text-slate-400">
        Loading geospatial corridor twin...
      </div>
    );
  }

  if (!corridor) {
    return (
      <div className="py-16 text-center text-sm text-slate-400">
        No corridors available. Use the + button in the header to ingest a corridor.
      </div>
    );
  }

  const counts = corridor.summaryCounts || {};
  const cov = corridor.coverageSummary || {};
  const isSynth = corridor.provenanceMode === 'SYNTHETIC_DEMO';

  return (
    <div className="space-y-4">
      {/* Corridor Summary & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-xl p-4">
        <div>
          <h1 className="text-base font-bold text-slate-50">{corridor.name}</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {corridor.stateRegion} · {corridor.totalLengthKm} km ({corridor.segmentCount} segments @
            ~100m) · Evidence Completeness: {Math.round((cov.overallCompleteness || 0) * 100)}% ·
            Speed Data:{' '}
            <span className={isSynth ? 'text-purple-300 font-medium' : 'text-slate-300'}>
              {cov.operatingSpeeds === 'AVAILABLE' || cov.operatingSpeeds === 'PARTIALLY_AVAILABLE'
                ? 'Observed Probes'
                : isSynth
                  ? 'Synthetic Demo Active'
                  : 'Unobserved (Tier 0 Context Screening)'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSyntheticToggle}
            title="Toggle clearly-labelled synthetic probe speeds to demonstrate Tier 2 speed-mismatch risk"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
              isSynth
                ? 'bg-purple-600/25 border-purple-400 text-purple-200 hover:bg-purple-600/40'
                : 'bg-slate-950 border-slate-700 text-slate-200 hover:border-purple-400/60'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {isSynth ? 'Clear Synthetic Demo' : 'Enable Synthetic Speed Demo'}
          </button>
          <button
            onClick={handleReanalyse}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Re-run 18-Stage Pipeline
          </button>
        </div>
      </div>

      {/* 5-Question Executive Screening Brief (Judge & Planner Quick-Read) */}
      {topFlaggedSeg && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 bg-slate-900/50 border border-slate-800/90 rounded-xl p-3 text-xs">
          <div className="space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Compass className="w-3 h-3 text-red-400" /> 1. Where Unsafe / Flagged
            </div>
            <button
              onClick={() => setSelectedSegmentId(topFlaggedSeg._id)}
              className="font-mono font-semibold text-slate-100 hover:text-emerald-300 text-left"
            >
              {topFlaggedSeg.segmentCode} (km {topFlaggedSeg.chainageStartKm}–{topFlaggedSeg.chainageEndKm})
            </button>
          </div>
          <div className="space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              2. Why It Is Risky
            </div>
            <div className="text-slate-200 truncate" title={topFlaggedSeg.quickSummary?.explanation}>
              {formatContextLabel(topFlaggedSeg.primaryContext)} · Bench{' '}
              {topFlaggedSeg.benchmark?.candidateBenchmarkKmh ?? '-'} km/h · VRU{' '}
              {topFlaggedSeg.quickSummary?.vruRisk}
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              3. Evidence Reliability
            </div>
            <div className="text-slate-200 font-mono">
              Tier {corridor.evidenceTier} · {Math.round((topFlaggedSeg.quickSummary?.evidenceCompleteness || 0) * 100)}% comp · P10–90{' '}
              {topFlaggedSeg.quickSummary?.uncertaintyLower ?? '-'}-{topFlaggedSeg.quickSummary?.uncertaintyUpper ?? '-'}
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              4. Next Action / Verify
            </div>
            <Link
              to="/verification"
              className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 font-medium"
            >
              Confirm missing tags / IRC zone <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              5. Budget Priority
            </div>
            <Link
              to="/scenarios"
              className="inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 font-medium"
            >
              Optimise INR Budget (MCKP) <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      )}

      {/* Selective Decision KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          ['PRIORITY_REVIEW', 'Priority Review', counts.PRIORITY_REVIEW || 0, 'text-red-400'],
          ['VERIFY_FIRST', 'Verify First', counts.VERIFY_FIRST || 0, 'text-amber-400'],
          ['MONITOR', 'Monitor', counts.MONITOR || 0, 'text-emerald-400'],
          ['CANNOT_ASSESS', 'Cannot Assess', counts.CANNOT_ASSESS || 0, 'text-slate-400']
        ].map(([key, label, val, colorCls]) => (
          <button
            key={key}
            onClick={() => setDecisionFilter(decisionFilter === key ? 'ALL' : key)}
            className={`text-left rounded-xl border p-3 transition ${
              decisionFilter === key
                ? 'bg-slate-800 border-emerald-500'
                : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="text-[11px] text-slate-400">{label}</div>
            <div className={`text-2xl font-bold font-mono mt-0.5 ${colorCls}`}>{val}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              {decisionFilter === key ? 'Filtered (click to reset)' : 'Click to filter'}
            </div>
          </button>
        ))}

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="text-[11px] text-slate-400">Candidate Safety Zones</div>
          <div className="text-2xl font-bold font-mono text-sky-400 mt-0.5">
            {safetyZones.length}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            IRC:99 / IRC:103 screening clusters
          </div>
        </div>
      </div>

      {/* Main Map + Prioritized Segment Table Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 space-y-3">
          <CorridorMap
            corridor={corridor}
            segments={segments}
            safetyZones={safetyZones}
            poiOverlays={poiOverlays}
            selectedSegmentId={selectedSegmentId}
            onSelectSegment={(id) => setSelectedSegmentId(id)}
          />

          {/* Coverage Gate Feasibility Notes */}
          {Array.isArray(cov.feasibilityNotes) && cov.feasibilityNotes.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1">
              <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-cyan-400" />
                Active Evidence Tier Feasibility Notes (Tier {corridor.evidenceTier})
              </div>
              <ul className="text-[11px] text-slate-400 space-y-0.5 list-disc pl-4">
                {cov.feasibilityNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Segment Ranking Table */}
        <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-slate-900/70 flex flex-col h-[615px]">
          <div className="p-3 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              Ranked Road Segments ({filteredSegments.length})
            </div>
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter code or context..."
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-100 w-44"
            />
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
            {filteredSegments.map((s) => {
              const qs = s.quickSummary || {};
              const meta = DECISION_META[qs.decisionClass] || DECISION_META.CANNOT_ASSESS;
              const isSelected = String(s._id) === String(selectedSegmentId);
              return (
                <button
                  key={s._id}
                  onClick={() => setSelectedSegmentId(s._id)}
                  className={`w-full text-left px-3.5 py-2.5 hover:bg-slate-800/60 transition flex items-center justify-between gap-3 ${
                    isSelected ? 'bg-emerald-500/10 border-l-2 border-emerald-400' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-100">
                        {s.segmentCode}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${meta.bgClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      km {s.chainageStartKm}–{s.chainageEndKm} · {formatContextLabel(s.primaryContext)} ·{' '}
                      Bench {s.benchmark?.candidateBenchmarkKmh ?? '-'} km/h
                      {s.speedEstimate?.centralEstimateKmh != null &&
                        ` · Op ${s.speedEstimate.centralEstimateKmh} km/h`}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-bold text-slate-100">
                      {qs.safetyPriorityScore ?? 'N/A'}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {qs.uncertaintyLower ?? '-'}–{qs.uncertaintyUpper ?? '-'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Candidate Safety Zones Strip */}
      {safetyZones.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              Candidate IRC Safety-Review Zones ({safetyZones.length})
            </h2>
            <span className="text-[11px] text-slate-400">
              Preliminary screening envelopes requiring field &amp; ROW check
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {safetyZones.map((z) => (
              <div
                key={z._id}
                className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-amber-300">{z.zoneCode}</span>
                  <span className="text-[11px] text-slate-400">
                    {z.totalLengthMetres}m · Bench {z.candidateBenchmarkKmh} km/h
                  </span>
                </div>
                <div className="font-semibold text-slate-100">{z.name}</div>
                <div className="text-[11px] text-slate-400">
                  Categories: {(z.recommendedTreatmentCategories || []).join(', ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Segment Inspector Drawer */}
      <SegmentInspectorDrawer
        segmentId={selectedSegmentId}
        onClose={() => setSelectedSegmentId(null)}
        onVerified={() => fetchMapBundle(corridor._id)}
      />
    </div>
  );
}
