import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Play,
  Loader2,
  MapPin,
  ArrowUpRight,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  COLOUR_MODES,
  DECISION_META,
  buildCorridorBundle,
} from '../adapters/previewDataAdapter.js';
import { useAppStore } from '../store/useAppStore.js';

export default function AnalysisWorkspace({ bundle }) {
  const isOpen = useAppStore((s) => s.analysisWorkspaceOpen);
  const setOpen = useAppStore((s) => s.setAnalysisWorkspaceOpen);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const setDecisionFilter = useAppStore((s) => s.setDecisionFilter);
  const colourMode = useAppStore((s) => s.colourMode);
  const setColourMode = useAppStore((s) => s.setColourMode);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const toggleSyntheticSpeedDemo = useAppStore((s) => s.toggleSyntheticSpeedDemo);
  const busyMessage = useAppStore((s) => s.busyMessage);
  const runAnalysisPipeline = useAppStore((s) => s.runAnalysisPipeline);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const openInspectorDrawer = useAppStore((s) => s.openInspectorDrawer);
  const showSafetyZones = useAppStore((s) => s.showSafetyZones);
  const toggleSafetyZones = useAppStore((s) => s.toggleSafetyZones);
  const showPois = useAppStore((s) => s.showPois);
  const togglePois = useAppStore((s) => s.togglePois);

  // Build comparative profile across NH-332 and SH-58
  const comparisonRows = useMemo(() => {
    const nh = buildCorridorBundle('nh-332');
    const sh = buildCorridorBundle('sh-58');
    return [nh, sh].map((b) => ({
      code: b.corridor.code,
      name: b.corridor.name,
      lengthKm: b.corridor.lengthKm,
      segments: b.corridor.segmentCount,
      avgPriority: b.summary.avgPriorityScore,
      avgEvidence: b.summary.avgEvidenceCompletenessPct,
      priorityCount: b.summary.decisionCounts.PRIORITY_REVIEW,
      verifyCount: b.summary.decisionCounts.VERIFY_FIRST,
    }));
  }, []);

  // Downsampled corridor risk profile for crisp Recharts rendering
  const chartData = useMemo(() => {
    if (!bundle) return [];
    const step = Math.max(1, Math.floor(bundle.segments.length / 26));
    return bundle.segments
      .filter((_, idx) => idx % step === 0 || idx === bundle.segments.length - 1)
      .map((s) => ({
        seg: `S${s.segmentNumber}`,
        km: Number(s.startKm.toFixed(1)),
        vruRisk: s.vruRisk ?? 0,
        highwayRisk: s.openHighwayRisk ?? 0,
        priority: s.priorityScore ?? 0,
        speed: useSyntheticSpeedDemo
          ? s.syntheticDemoSpeedKmh
          : s.operatingSpeedKmh ?? null,
      }));
  }, [bundle, useSyntheticSpeedDemo]);

  const filteredRanked = useMemo(() => {
    if (!bundle) return [];
    const list =
      decisionFilter === 'ALL'
        ? bundle.rankedSegments
        : bundle.segments
            .filter((s) => s.decision === decisionFilter)
            .sort((a, b) => (b.priorityScore ?? -1) - (a.priorityScore ?? -1))
            .slice(0, 14);
    return list;
  }, [bundle, decisionFilter]);

  if (!bundle) return null;

  const counts = bundle.summary.decisionCounts;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-[#452637]/45"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.985 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label="Corridor Analysis Workspace"
            className="relative z-10 flex h-[92dvh] md:h-[86dvh] w-full max-w-[1200px] flex-col overflow-hidden rounded-t-3xl md:rounded-3xl border border-[#E3A7AF]/75 bg-[#FFF5F2] text-[#452637] shadow-2xl"
          >
            {/* Workspace Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E3A7AF]/75 px-6 py-4">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.18em] text-[#B83F59] uppercase">
                  Corridor Screening Analysis · {bundle.corridor.code}
                </div>
                <h2 className="mt-0.5 font-display text-xl md:text-2xl font-bold text-[#452637]">
                  {bundle.corridor.name}
                </h2>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={Boolean(busyMessage)}
                  onClick={runAnalysisPipeline}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#B83F59] px-4 py-2 font-display text-xs font-bold text-[#FFF5F2] transition-colors hover:bg-[#9E334B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {busyMessage ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                  <span>{busyMessage ? 'Running pipeline...' : 'Run Analysis Pipeline'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close analysis workspace"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E3A7AF]/75 text-[#CFE0E4] hover:bg-white/8 hover:text-[#452637] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Analytics Content */}
            <div className="flex-1 overflow-y-auto st-scroll p-6 space-y-6">
              {/* Executive Screening Brief + Controls */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                <div className="lg:col-span-2 rounded-2xl border border-[#E3A7AF]/75 bg-[#FFE5E5]/70 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-[#452637]">
                      Executive Screening Brief
                    </h3>
                    <span className="text-xs text-[#6E4458]">{bundle.summary.pipelineStatus}</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#C6D9DE]">
                    {bundle.corridor.executiveSummary}
                  </p>

                  {/* Decision Triage Distribution & Filter */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {[
                      { id: 'ALL', label: `All (${bundle.segments.length})`, color: '#F5FAFA' },
                      { id: 'MONITOR', label: `Monitor (${counts.MONITOR})`, color: '#35E5AA' },
                      {
                        id: 'VERIFY_FIRST',
                        label: `Verify first (${counts.VERIFY_FIRST})`,
                        color: '#FFB547',
                      },
                      {
                        id: 'PRIORITY_REVIEW',
                        label: `Priority review (${counts.PRIORITY_REVIEW})`,
                        color: '#FF4D61',
                      },
                      {
                        id: 'CANNOT_ASSESS',
                        label: `Cannot assess (${counts.CANNOT_ASSESS})`,
                        color: '#A3AAB8',
                      },
                    ].map((f) => {
                      const active = decisionFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setDecisionFilter(f.id)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                            active
                              ? 'bg-white/14 text-[#452637] ring-1 ring-white/30'
                              : 'bg-[#FFF5F2] text-[#6E4458] hover:text-[#452637]'
                          }`}
                        >
                          <span
                            className="mr-1.5 inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: f.color }}
                          />
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Colour Mode, Map Overlays & Synthetic Demo */}
                <div className="rounded-2xl border border-[#E3A7AF]/75 bg-[#FFE5E5]/70 p-5 space-y-3.5">
                  <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#452637]">
                    <SlidersHorizontal className="h-4 w-4 text-[#B83F59]" />
                    <span>Map Display & Demo Controls</span>
                  </div>

                  <div>
                    <label
                      htmlFor="analysis-colour-mode"
                      className="mb-1 block text-[11px] text-[#6E4458]"
                    >
                      Geographical Colour Mode
                    </label>
                    <select
                      id="analysis-colour-mode"
                      value={colourMode}
                      onChange={(e) => setColourMode(e.target.value)}
                      className="w-full rounded-xl border border-[#E3A7AF]/75 bg-[#FFF5F2] px-3 py-2 text-xs text-[#452637] focus:border-[#5DF2BC] focus:outline-none"
                    >
                      {COLOUR_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2 pt-1 text-xs">
                    <label className="flex items-center justify-between text-[#CFE0E4] cursor-pointer">
                      <span>Safety review zone polygons</span>
                      <input
                        type="checkbox"
                        checked={showSafetyZones}
                        onChange={toggleSafetyZones}
                        className="h-4 w-4 accent-[#FFB84D]"
                      />
                    </label>
                    <label className="flex items-center justify-between text-[#CFE0E4] cursor-pointer">
                      <span>Contextual corridor POI markers</span>
                      <input
                        type="checkbox"
                        checked={showPois}
                        onChange={togglePois}
                        className="h-4 w-4 accent-[#38D9E6]"
                      />
                    </label>
                    <label className="flex items-center justify-between text-[#CFE0E4] cursor-pointer">
                      <span>Synthetic speed demonstration</span>
                      <input
                        type="checkbox"
                        checked={useSyntheticSpeedDemo}
                        onChange={toggleSyntheticSpeedDemo}
                        className="h-4 w-4 accent-[#5DF2BC]"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Charts Row: Risk Profile & Safety Review Zones */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                <div className="lg:col-span-2 rounded-2xl border border-[#E3A7AF]/75 bg-[#FFE5E5]/70 p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-[#452637]">
                        Corridor Risk & Priority Profile
                      </h3>
                      <p className="text-xs text-[#6E4458]">
                        VRU risk vs. Open highway risk and composite priority across chainage
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-[11px] text-[#6E4458]">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#FFB84D]" /> VRU Risk
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#38D9E6]" /> Highway Risk
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#B83F59]" /> Priority
                      </span>
                    </div>
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%" debounce={50}>
                      <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                        <CartesianGrid stroke="rgba(184,63,89,0.14)" vertical={false} />
                        <XAxis
                          dataKey="seg"
                          tick={{ fill: '#6E4458', fontSize: 11 }}
                          axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                          tickLine={false}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tick={{ fill: '#6E4458', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#FFF5F2',
                            border: '1px solid rgba(227,167,175,0.75)',
                            borderRadius: '12px',
                            fontSize: '12px',
                            color: '#F5FAFA',
                          }}
                        />
                        <Bar dataKey="vruRisk" name="VRU Risk" fill="#FFB547" radius={[3, 3, 0, 0]} barSize={8} />
                        <Bar dataKey="highwayRisk" name="Highway Risk" fill="#38D9E6" radius={[3, 3, 0, 0]} barSize={8} />
                        <Line
                          type="monotone"
                          dataKey="priority"
                          name="Priority Score"
                          stroke="#35E5AA"
                          strokeWidth={2}
                          dot={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Safety Review Zones & Evidence Completeness */}
                <div className="rounded-2xl border border-[#E3A7AF]/75 bg-[#FFE5E5]/70 p-5 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[#452637]">
                      Safety Review Zones
                    </h3>
                    <div className="mt-3 space-y-2.5">
                      {bundle.safetyZones.map((zone) => {
                        const meta = DECISION_META[zone.severity];
                        const midSegNum = Math.round((zone.startSeg + zone.endSeg) / 2);
                        const midSeg = bundle.segments.find((s) => s.segmentNumber === midSegNum);
                        return (
                          <button
                            key={zone.id}
                            type="button"
                            onClick={() => {
                              if (midSeg) {
                                selectSegment(midSeg.id, { focusCamera: true });
                                setOpen(false);
                              }
                            }}
                            className="w-full rounded-xl border border-[#E3A7AF]/75 bg-[#FFF5F2] p-3 text-left transition-colors hover:border-[#5DF2BC]/40 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#452637]">
                                <MapPin className="h-3.5 w-3.5" style={{ color: meta?.color }} />
                                {zone.name}
                              </span>
                              <span className="text-[11px] text-[#6E4458] tabular-nums">
                                Seg {zone.startSeg}–{zone.endSeg}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-[#6E4458]">{zone.note}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t border-[#E3A7AF]/75 pt-3">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-[#6E4458]">Corridor evidence completeness</span>
                      <span className="font-bold text-[#B83F59]">
                        {bundle.summary.avgEvidenceCompletenessPct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#B83F59]"
                        style={{ width: `${bundle.summary.avgEvidenceCompletenessPct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 text-[11px] text-[#6E4458] tabular-nums">
                      {bundle.summary.unverifiedLimitCount} of {bundle.summary.segmentCount}{' '}
                      segments lack confirmed legal speed limit records
                    </div>
                  </div>
                </div>
              </div>

              {/* Ranked Road Segments + Corridor Risk Comparison */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                <div className="lg:col-span-2 rounded-2xl border border-[#E3A7AF]/75 bg-[#FFE5E5]/70 p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-[#452637]">
                      Ranked Road Segments
                    </h3>
                    <span className="text-xs text-[#6E4458]">
                      Click any segment to focus map & inspect
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E3A7AF]/75 text-[#6E4458]">
                          <th className="py-2 pr-3 font-medium">Segment</th>
                          <th className="py-2 px-3 font-medium">Context</th>
                          <th className="py-2 px-3 font-medium">Decision</th>
                          <th className="py-2 px-3 font-medium text-right">Priority</th>
                          <th className="py-2 pl-3 font-medium text-right">Evidence</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6 tabular-nums">
                        {filteredRanked.map((seg) => {
                          const meta = DECISION_META[seg.decision];
                          return (
                            <tr
                              key={seg.id}
                              onClick={() => {
                                selectSegment(seg.id, { focusCamera: true });
                                setOpen(false);
                                openInspectorDrawer('risk');
                              }}
                              className="transition-colors hover:bg-white/6 cursor-pointer"
                            >
                              <td className="py-2.5 pr-3 font-semibold text-[#452637] whitespace-nowrap">
                                Seg {seg.segmentNumber}
                              </td>
                              <td className="py-2.5 px-3 text-[#CFE0E4]">{seg.roadContext}</td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span style={{ color: meta?.color }} className="font-medium">
                                  {meta?.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-semibold text-[#452637]">
                                {seg.priorityScore ?? '—'}
                              </td>
                              <td className="py-2.5 pl-3 text-right text-[#6E4458]">
                                {seg.evidenceCompletenessPct}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Road Risk Comparison: NH-332 vs SH-58 */}
                <div className="rounded-2xl border border-[#E3A7AF]/75 bg-[#FFE5E5]/70 p-5">
                  <h3 className="font-display text-sm font-semibold text-[#452637]">
                    Corridor Risk Comparison
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6E4458]">
                    Preview benchmark across monitored Tamil Nadu corridors
                  </p>
                  <div className="mt-4 space-y-3">
                    {comparisonRows.map((row) => (
                      <div
                        key={row.code}
                        className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFF5F2] p-3.5 text-xs tabular-nums"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-display text-sm font-bold text-[#452637]">
                            {row.code}
                          </span>
                          <span className="text-[#6E4458]">
                            {row.lengthKm} km · {row.segments} seg
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6E4458]">{row.name}</div>
                        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#E3A7AF]/75 pt-2.5">
                          <div>
                            <div className="text-[10px] text-[#6E4458]">Avg Priority</div>
                            <div className="font-bold text-[#452637]">{row.avgPriority}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[#6E4458]">Verify First</div>
                            <div className="font-bold text-[#FFB547]">{row.verifyCount}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[#6E4458]">Priority Rev.</div>
                            <div className="font-bold text-[#FF4D61]">{row.priorityCount}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E3A7AF]/75 bg-white/5 py-2.5 text-xs font-medium text-[#E6F4F7] hover:bg-white/10 cursor-pointer"
                  >
                    <span>Return to Corridor Map</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
