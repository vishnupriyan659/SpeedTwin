import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { ArrowUpDown, Info, GitCompare, Check, ShieldAlert, Gauge, AlertTriangle } from 'lucide-react';
import { SPEED_CONTEXT_FILTERS } from '../../../adapters/analyticsAdapter.js';
import { computeDriverGuidanceForSegment } from '../../../engine/liveDriveNavRoute.js';
import { VEHICLE_CATEGORIES } from '../../../services/apiContracts.ts';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import { isBackendConfigured, isValidMongoObjectId, speedtwinApi } from '../../../services/speedtwinApiClient.js';
import { AnimatedNumber, useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import SignatureSpeedProfile from '../SignatureSpeedProfile.jsx';
import AnalyticsCorridorMap from '../AnalyticsCorridorMap.jsx';

const TONE_COLORS = {
  normal: '#35E5AA',
  caution: '#FFB547',
  elevated: '#FF8A3D',
  high: '#FF4D61',
  severe: '#E11D48',
  muted: '#64748B',
};

export default function SpeedIntelligenceSection({ analytics, filteredSegments }) {
  const reducedMotion = useReducedMotionPref();
  const [sortField, setSortField] = useState('benchmarkDifferentialKmh');
  const [sortDir, setSortDir] = useState('desc');
  const [inspectorVehicle, setInspectorVehicle] = useState('passenger_car');
  const [inspectorNight, setInspectorNight] = useState(false);

  const contextFilter = useAppStore((s) => s.analytics.contextFilter);
  const setAnalyticsContextFilter = useAppStore((s) => s.setAnalyticsContextFilter);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const comparedSegmentIds = useAppStore((s) => s.analytics.comparedSegmentIds);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);
  const toggleAnalyticsCompareSegment = useAppStore((s) => s.toggleAnalyticsCompareSegment);

  const { summary, diffBuckets, roadContextComparisons, speedTransitions, safetyZoneSummaries } =
    analytics;

  const sortedSegments = useMemo(() => {
    const list = [...filteredSegments];
    list.sort((a, b) => {
      const va = a[sortField];
      const vb = b[sortField];
      // Push nulls to the bottom regardless of sort direction
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      return sortDir === 'asc' ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
    return list;
  }, [filteredSegments, sortField, sortDir]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const filteredIds = filteredSegments.map((s) => s.id);

  // Active segment for V10 6-Metric Speed Taxonomy & driverGuidance Inspector
  const inspectedSegment = useMemo(() => {
    if (selectedSegmentId) {
      const found = analytics.segments.find((s) => s.id === selectedSegmentId);
      if (found) return found;
    }
    return analytics.priorityQueue?.[0] || filteredSegments[0] || analytics.segments[0] || null;
  }, [selectedSegmentId, analytics.segments, analytics.priorityQueue, filteredSegments]);

  const [liveExplain, setLiveExplain] = useState(null);

  useEffect(() => {
    if (!isBackendConfigured() || !inspectedSegment || !isValidMongoObjectId(inspectedSegment.id)) {
      setLiveExplain(null);
      return;
    }
    let active = true;
    speedtwinApi.speed.segmentGuidance(inspectedSegment.id).then((res) => {
      if (active && res.ok) setLiveExplain(res.data);
    });
    return () => {
      active = false;
    };
  }, [inspectedSegment?.id]);

  const inspectedGuidance = useMemo(() => {
    if (!inspectedSegment) return null;
    const enrichedSeg = liveExplain
      ? {
          ...inspectedSegment,
          backendDriverGuidance: liveExplain.driverGuidance,
          backendSpeedCategories: liveExplain.categories,
        }
      : inspectedSegment;
    return computeDriverGuidanceForSegment(enrichedSeg, inspectorVehicle, {
      isNightTime: inspectorNight,
    });
  }, [inspectedSegment, liveExplain, inspectorVehicle, inspectorNight]);

  return (
    <div className="space-y-5">
      {/* Strict Methodological Distinction Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#38BDF8]/25 bg-[#062330]/90 px-4 py-3 text-xs text-[#D6E6EA]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
        <div className="leading-relaxed">
          <strong className="font-semibold text-[#F5FAFA]">
            Benchmark Exceedance vs Confirmed Legal Speed Limit:
          </strong>{' '}
          Operating speed exceeding the preliminary engineering benchmark (
          <span className="font-semibold text-[#FF6B7A] tabular-nums">
            {summary.benchmarkExceedanceCount} / {summary.comparableBenchmarkCount}
          </span>{' '}
          comparable segments) indicates an engineering speed-alignment concern, not a legal
          violation. Confirmed exceedance of a legally verified posted speed limit can only be
          evaluated where signage is verified (
          <span className="font-semibold text-[#F5FAFA] tabular-nums">
            {summary.confirmedLegalExceedanceCount} / {summary.legalComparableCount}
          </span>{' '}
          comparable verified-limit segments; {summary.missingPostedLimitCount} segments lack
          verified signage).
        </div>
      </div>

      {/* Road Context Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {SPEED_CONTEXT_FILTERS.map((f) => {
          const active = contextFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setAnalyticsContextFilter(f.id)}
              className={`st-interactive st-focus-ring rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                active
                  ? 'border-[#5DF2BC]/55 bg-[#5DF2BC]/14 text-[#5DF2BC]'
                  : 'border-white/10 bg-[#05202A]/85 text-[#B7CCD1] hover:border-white/25 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          );
        })}
        <span className="ml-auto text-[11px] text-[#8FA8AE] tabular-nums">
          Showing {filteredSegments.length} of {analytics.segments.length} segments
        </span>
      </div>

      {/* V10 6-Metric Speed Taxonomy & driverGuidance Inspector */}
      {inspectedSegment && inspectedGuidance && (
        <section className="rounded-2xl border border-white/12 bg-[#05202A]/95 p-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/8 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Gauge className="h-4 w-4 text-[#5DF2BC]" />
                <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                  V10 6-Metric Speed Taxonomy &amp; Driver Guidance Contract · Segment{' '}
                  {inspectedSegment.segmentNumber}
                </h3>
                <DataProvenanceBadge
                  state={isBackendConfigured() ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                  compact
                />
              </div>
              <p className="mt-0.5 text-[11px] text-[#9BB3B9]">
                {inspectedSegment.roadContext} · {inspectedSegment.startKm.toFixed(2)}–
                {inspectedSegment.endKm.toFixed(2)} km · Strictly separates legal posted limits,
                OSM tags, field speed, predicted operating speed, experimental benchmarks, and live GPS.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Preview guidance for vehicle category"
                value={inspectorVehicle}
                onChange={(e) => setInspectorVehicle(e.target.value)}
                className="st-focus-ring rounded-lg border border-white/14 bg-[#03141B] px-2.5 py-1 text-[11px] font-medium text-[#E2EEF0] cursor-pointer"
              >
                {VEHICLE_CATEGORIES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setInspectorNight((v) => !v)}
                className={`st-interactive st-focus-ring rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  inspectorNight
                    ? 'border-[#818CF8]/55 bg-[#6366F1]/20 text-[#C7D2FE]'
                    : 'border-white/12 bg-[#03141B] text-[#9BB3B9] hover:text-white'
                }`}
              >
                {inspectorNight ? 'Night Caution: ON' : 'Daytime Context'}
              </button>
            </div>
          </div>

          {/* 6 Distinct Speed Metrics */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 tabular-nums">
            <div className="rounded-xl border border-[#5DF2BC]/22 bg-[#03161D]/80 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5DF2BC]">
                1. Verified Posted Limit
              </div>
              <div className="mt-1 font-display text-base font-extrabold text-[#F5FAFA]">
                {inspectedGuidance.verifiedPostedLimitKmh !== null
                  ? `${inspectedGuidance.verifiedPostedLimitKmh} km/h`
                  : 'Unverified'}
              </div>
              <div className="mt-0.5 text-[10px] text-[#8FA8AE]">
                {inspectedGuidance.verifiedPostedLimitKmh !== null
                  ? 'Field-verified legal limit'
                  : 'No field-verified IRC:67 sign'}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#03161D]/80 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                2. OSM Recorded Tag
              </div>
              <div className="mt-1 font-display text-base font-extrabold text-[#F5FAFA]">
                {inspectedGuidance.osmRecordedSpeedKmh != null
                  ? `${inspectedGuidance.osmRecordedSpeedKmh} km/h`
                  : 'Not tagged'}
              </div>
              <div className="mt-0.5 text-[10px] text-[#8FA8AE]">
                Crowdsourced map metadata only
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#03161D]/80 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9BB3B9]">
                3. Observed Traffic Speed
              </div>
              <div className="mt-1 font-display text-base font-extrabold text-[#9BB3B9]">
                Unavailable
              </div>
              <div className="mt-0.5 text-[10px] text-[#7D989F]">
                Requires ≥ 3 independent field V85 samples
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#03161D]/80 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                4. Predicted Operating Speed
              </div>
              <div className="mt-1 font-display text-base font-extrabold text-[#38BDF8]">
                {inspectedSegment.operatingSpeedKmh !== null
                  ? `${inspectedSegment.operatingSpeedKmh} km/h`
                  : 'Unavailable'}
              </div>
              <div className="mt-0.5 text-[10px] text-[#8FA8AE]">
                Modelled screening estimate
              </div>
            </div>

            <div className="rounded-xl border border-[#FFB547]/25 bg-[#03161D]/80 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#FFB547]">
                5. Experimental Benchmark
              </div>
              <div className="mt-1 font-display text-base font-extrabold text-[#FFB547]">
                {inspectedGuidance.experimentalBenchmarkKmh !== null
                  ? `${inspectedGuidance.experimentalBenchmarkKmh} km/h`
                  : 'Unavailable'}
              </div>
              <div className="mt-0.5 text-[10px] text-[#D6B98C]">
                NOT an official legal speed limit
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#03161D]/80 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#A3B9BE]">
                6. Live GPS Speed
              </div>
              <div className="mt-1 font-display text-base font-extrabold text-[#8FA8AE]">
                Inactive
              </div>
              <div className="mt-0.5 text-[10px] text-[#7D989F]">
                Active only during Live Drive GPS mode
              </div>
            </div>
          </div>

          {/* Driver Guidance Output + Honest Suppression & Metadata */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div
              className={`rounded-xl border p-3.5 lg:col-span-7 ${
                inspectedGuidance.numericalGuidanceSuppressed
                  ? 'border-[#FFB547]/35 bg-[#FFB547]/[0.07]'
                  : 'border-[#5DF2BC]/35 bg-[#5DF2BC]/[0.07]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#F5FAFA]">
                  {inspectedGuidance.numericalGuidanceSuppressed ? (
                    <AlertTriangle className="h-4 w-4 text-[#FFB547]" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-[#5DF2BC]" />
                  )}
                  <span>
                    driverGuidance Output:{' '}
                    {inspectedGuidance.numericalGuidanceSuppressed
                      ? 'Numeric Speed Recommendation Suppressed'
                      : inspectedGuidance.advisorySpeedKmh != null
                        ? `${inspectedGuidance.advisorySpeedKmh} km/h Advisory Guidance`
                        : 'Advisory Unavailable'}
                  </span>
                </div>
                <span className="rounded-md border border-white/12 bg-[#03161D]/80 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#CFE0E4]">
                  Confidence: {inspectedGuidance.confidence}
                </span>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-[#E2EEF0]">
                {inspectedGuidance.numericalGuidanceSuppressed
                  ? inspectedGuidance.suppressionReason || inspectedGuidance.cautionMessage
                  : inspectedGuidance.cautionMessage}
              </p>

              {inspectedGuidance.cautionReasons?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {inspectedGuidance.cautionReasons.map((reason, idx) => (
                    <span
                      key={idx}
                      className="rounded-md border border-white/10 bg-[#03161D]/75 px-2 py-0.5 text-[10.5px] text-[#CFE0E4]"
                    >
                      {reason}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-[#03161D]/75 p-3.5 text-[11px] text-[#B7CCD1] lg:col-span-5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[#8FA8AE]">Evidence completeness</span>
                <span className="font-semibold text-[#F5FAFA] tabular-nums">
                  {inspectedSegment.evidenceCompletenessPct}%
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#8FA8AE]">Validation status</span>
                <span className="font-semibold text-[#FFB547]">
                  NOT_EVALUATED (field speed data required)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#8FA8AE]">Data sources</span>
                <span className="truncate max-w-[230px] text-[#E2EEF0]">
                  OSM geometry · Preliminary screening
                </span>
              </div>
              <div className="border-t border-white/8 pt-1.5 text-[10.5px] text-[#9BB3B9]">
                <strong className="text-[#E2EEF0]">Missing information:</strong>{' '}
                {inspectedGuidance.missingEvidence?.length
                  ? inspectedGuidance.missingEvidence.join('; ')
                  : 'Field-measured V85 speed validation pending.'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Signature Speed Profile + Spatial Exceedance Map */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <SignatureSpeedProfile
            analytics={analytics}
            segments={filteredSegments}
            title="Corridor Speed Intelligence Profile"
          />
        </div>
        <div className="xl:col-span-5">
          <AnalyticsCorridorMap
            analytics={analytics}
            filteredIds={filteredIds}
            visualMode="exceedance"
            heightClass="h-[310px] sm:h-[360px] xl:h-[395px]"
            title="Benchmark Exceedance Spatial Map"
          />
        </div>
      </section>

      {/* Differential Distribution + Posted Limit Coverage + Transitions */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Speed Differential Histogram */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Speed Differential Distribution
            </h3>
            <span className="text-[11px] text-[#8FA8AE]">Operating − Benchmark</span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
            Segment counts across exceedance bands (missing inputs shown separately)
          </p>

          <div className="mt-3 h-[215px] w-full">
            <ResponsiveContainer width="100%" height="100%" debounce={50}>
              <BarChart
                key={analytics.corridor.id}
                data={diffBuckets}
                margin={{ top: 10, right: 8, left: -16, bottom: 4 }}
              >
                <CartesianGrid
                  stroke="rgba(214,230,234,0.08)"
                  strokeDasharray="3 4"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#9BB3B9', fontSize: 10.5 }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#9BB3B9', fontSize: 10.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{
                    backgroundColor: '#031A22',
                    borderColor: 'rgba(255,255,255,0.14)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#F5FAFA',
                  }}
                />
                <Bar
                  dataKey="count"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={!reducedMotion}
                  animationDuration={780}
                  animationEasing="ease-out"
                >
                  {diffBuckets.map((entry) => (
                    <Cell key={entry.id} fill={TONE_COLORS[entry.tone]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Posted Speed Limit Coverage & Continuous Speed Zones */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-4 space-y-4">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Posted Speed Limit Coverage
            </h3>
            <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
              Verified legal speed signage inventory along {analytics.corridor.code}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2.5 tabular-nums">
              <div className="rounded-xl border border-white/8 bg-[#03161D]/75 p-3">
                <div className="text-[10.5px] text-[#8FA8AE]">Verified posted limits</div>
                <div className="mt-1 font-display text-lg font-extrabold text-[#5DF2BC]">
                  <AnimatedNumber value={summary.verifiedPostedLimitCount} animateOnMount duration={460} />{' '}
                  <span className="text-xs font-medium text-[#8FA8AE]">
                    ({summary.postedLimitCoveragePct}%)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#03161D]/75 p-3">
                <div className="text-[10.5px] text-[#8FA8AE]">Unknown / unverified</div>
                <div className="mt-1 font-display text-lg font-extrabold text-[#FFB547]">
                  <AnimatedNumber value={summary.missingPostedLimitCount} animateOnMount duration={460} />{' '}
                  <span className="text-xs font-medium text-[#8FA8AE]">
                    ({100 - summary.postedLimitCoveragePct}%)
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-white/8 pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-bold text-[#F5FAFA]">
                Continuous Safety Zones
              </h4>
              <span className="text-[10px] text-[#7D989F]">Preview zones</span>
            </div>
            <div className="mt-2 space-y-1.5 max-h-[125px] overflow-y-auto st-scroll pr-1">
              {safetyZoneSummaries.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() =>
                    z.firstSegmentId &&
                    setAnalyticsSelectedSegment(z.firstSegmentId, { focusMap: true })
                  }
                  className="st-interactive flex w-full items-center justify-between rounded-lg border border-white/6 bg-[#03161D]/70 px-2.5 py-1.5 text-left text-[11px] hover:border-[#5DF2BC]/40 cursor-pointer tabular-nums"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate font-semibold text-[#E2EEF0]">{z.name}</div>
                    <div className="text-[10px] text-[#8FA8AE]">
                      {z.segmentCount} segs · {z.exceedanceCount} exceed benchmark
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-display font-bold text-[#38BDF8]">
                      {z.avgOperatingSpeedKmh !== null ? `${z.avgOperatingSpeedKmh}` : '—'}
                    </div>
                    <div className="text-[10px] text-[#35E5AA]">
                      Bench {z.avgBenchmarkKmh !== null ? z.avgBenchmarkKmh : '—'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
            <div className="mt-2 text-[10.5px] text-[#7D989F]">
              Zone groupings reflect continuous preliminary screening segments along the corridor.
            </div>
          </div>
        </div>

        {/* Speed Consistency & Transition Points */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-3">
          <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
            Speed Transition Zones
          </h3>
          <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
            Adjacent steps ≥ 12 km/h operating or ≥ 15 km/h benchmark
          </p>

          <div className="mt-3 space-y-2 max-h-[245px] overflow-y-auto st-scroll pr-1 tabular-nums">
            {speedTransitions.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#8FA8AE]">
                No abrupt segment-to-segment transitions detected.
              </div>
            ) : (
              speedTransitions.slice(0, 10).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onMouseEnter={() => setAnalyticsHoveredSegment(t.segmentId)}
                  onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                  onClick={() => setAnalyticsSelectedSegment(t.segmentId, { focusMap: true })}
                  className="st-interactive flex w-full flex-col gap-0.5 rounded-xl border border-white/8 bg-[#03161D]/72 px-3 py-2 text-left text-[11px] hover:border-[#5DF2BC]/45 cursor-pointer"
                >
                  <div className="flex items-center justify-between font-semibold text-[#F5FAFA]">
                    <span>
                      Seg {t.fromSegmentNumber} → {t.toSegmentNumber}
                    </span>
                    <span className="text-[#9BB3B9]">{t.chainageKm.toFixed(2)} km</span>
                  </div>
                  <div className="truncate text-[10.5px] text-[#9BB3B9]">
                    {t.fromContext} → {t.toContext}
                  </div>
                  <div className="flex items-center gap-3 text-[10.5px]">
                    {t.benchmarkDeltaKmh !== null && (
                      <span className="text-[#35E5AA]">
                        Bench {t.benchmarkDeltaKmh > 0 ? '+' : ''}
                        {t.benchmarkDeltaKmh} km/h
                      </span>
                    )}
                    {t.operatingDeltaKmh !== null && (
                      <span className="text-[#38BDF8]">
                        Op {t.operatingDeltaKmh > 0 ? '+' : ''}
                        {t.operatingDeltaKmh} km/h
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Road Context Comparison Table */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4">
        <div className="pb-3 border-b border-white/8">
          <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
            Road Context Speed Comparison
          </h3>
          <p className="text-[11px] text-[#8FA8AE]">
            Sample-based means per corridor environment (exact segment denominators disclosed; no synthetic percentiles)
          </p>
        </div>
        <div className="mt-3 overflow-x-auto st-scroll">
          <table className="w-full min-w-[660px] border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-white/8 text-[11px] text-[#8FA8AE]">
                <th className="py-2 pr-3 font-semibold">Road Context</th>
                <th className="px-3 py-2 font-semibold text-right">Segments</th>
                <th className="px-3 py-2 font-semibold text-right">Mean Operating</th>
                <th className="px-3 py-2 font-semibold text-right">Mean Benchmark</th>
                <th className="px-3 py-2 font-semibold text-right">Mean Differential</th>
                <th className="px-3 py-2 font-semibold text-right">Exceed Benchmark</th>
                <th className="pl-3 py-2 font-semibold text-right">Posted Verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {roadContextComparisons.map((row) => (
                <tr key={row.roadContext} className="hover:bg-white/[0.025]">
                  <td className="py-2 pr-3 font-medium text-[#F5FAFA]">{row.roadContext}</td>
                  <td className="px-3 py-2 text-right text-[#B7CCD1]">{row.segmentCount}</td>
                  <td className="px-3 py-2 text-right font-semibold text-[#38BDF8]">
                    {row.avgOperatingSpeedKmh !== null ? `${row.avgOperatingSpeedKmh} km/h` : 'Unavail.'}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-[#35E5AA]">
                    {row.avgBenchmarkKmh !== null ? `${row.avgBenchmarkKmh} km/h` : 'Unavail.'}
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-display font-bold ${
                      row.avgDifferentialKmh === null
                        ? 'text-[#8FA8AE]'
                        : row.avgDifferentialKmh > 0
                          ? 'text-[#FF6B7A]'
                          : 'text-[#35E5AA]'
                    }`}
                  >
                    {row.avgDifferentialKmh !== null
                      ? `${row.avgDifferentialKmh > 0 ? '+' : ''}${row.avgDifferentialKmh} km/h`
                      : 'Unavail.'}
                  </td>
                  <td className="px-3 py-2 text-right text-[#E2EEF0]">
                    {row.exceedanceCount} / {row.comparableCount}
                  </td>
                  <td className="pl-3 py-2 text-right text-[#B7CCD1]">
                    {row.postedVerifiedCount} / {row.segmentCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Full Sortable Segment Speed Table */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/8">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Segment Speed Audit Table
            </h3>
            <p className="text-[11px] text-[#8FA8AE]">
              Click column headings to sort · Hover to highlight on map · Click row to inspect · Toggle compare (up to 4 segments)
            </p>
          </div>
          <span className="text-[11px] text-[#8FA8AE] tabular-nums">
            {sortedSegments.length} rows
          </span>
        </div>

        <div className="mt-3 max-h-[420px] overflow-auto st-scroll">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs tabular-nums">
            <thead className="sticky top-0 z-10 bg-[#05202A]">
              <tr className="border-b border-white/10 text-[11px] text-[#8FA8AE]">
                <th className="py-2 pr-2 font-semibold w-10">Cmp</th>
                {[
                  { id: 'segmentNumber', label: 'Segment', align: 'left' },
                  { id: 'roadContext', label: 'Context', align: 'left' },
                  { id: 'startKm', label: 'Chainage', align: 'left' },
                  { id: 'operatingSpeedKmh', label: 'Operating', align: 'right' },
                  { id: 'preliminaryBenchmarkKmh', label: 'Prelim. Bench', align: 'right' },
                  { id: 'recordedPostedLimitKmh', label: 'Posted Limit', align: 'right' },
                  { id: 'benchmarkDifferentialKmh', label: 'Differential', align: 'right' },
                  { id: 'evidenceCompletenessPct', label: 'Evidence', align: 'right' },
                ].map((col) => (
                  <th
                    key={col.id}
                    className={`px-2.5 py-2 font-semibold ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col.id)}
                      className={`inline-flex items-center gap-1 hover:text-white cursor-pointer ${
                        sortField === col.id ? 'text-[#5DF2BC]' : ''
                      }`}
                    >
                      <span>{col.label}</span>
                      <ArrowUpDown className="h-3 w-3 opacity-70" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {sortedSegments.map((seg) => {
                const isSelected = selectedSegmentId === seg.id;
                const isHovered = hoveredSegmentId === seg.id;
                const isCompared = comparedSegmentIds.includes(seg.id);

                return (
                  <tr
                    key={seg.id}
                    onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                    onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                    onClick={() => setAnalyticsSelectedSegment(seg.id, { focusMap: true })}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#0F4150]/85'
                        : isHovered
                          ? 'bg-[#0B323F]/75'
                          : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td
                      className="py-2 pr-2"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleAnalyticsCompareSegment(seg.id);
                      }}
                    >
                      <button
                        type="button"
                        aria-label={`Toggle Segment ${seg.segmentNumber} in comparison`}
                        className={`flex h-5 w-5 items-center justify-center rounded border cursor-pointer ${
                          isCompared
                            ? 'border-[#5DF2BC] bg-[#5DF2BC]/20 text-[#5DF2BC]'
                            : 'border-white/20 text-transparent hover:border-white/45'
                        }`}
                      >
                        {isCompared ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <GitCompare className="h-2.5 w-2.5 text-[#7D989F]" />
                        )}
                      </button>
                    </td>
                    <td className="px-2.5 py-2 font-display font-bold text-[#F5FAFA]">
                      Seg {seg.segmentNumber}
                    </td>
                    <td className="px-2.5 py-2 text-[#D6E6EA]">{seg.roadContext}</td>
                    <td className="px-2.5 py-2 text-[#9BB3B9]">
                      {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold text-[#38BDF8]">
                      {seg.operatingSpeedKmh !== null ? `${seg.operatingSpeedKmh} km/h` : 'Unavail.'}
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold text-[#35E5AA]">
                      {seg.preliminaryBenchmarkKmh !== null
                        ? `${seg.preliminaryBenchmarkKmh} km/h`
                        : 'Unavail.'}
                    </td>
                    <td className="px-2.5 py-2 text-right text-[#E2EEF0]">
                      {seg.recordedPostedLimitKmh !== null
                        ? `${seg.recordedPostedLimitKmh} km/h`
                        : 'Unknown'}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-display font-bold ${
                        seg.benchmarkDifferentialKmh === null
                          ? 'text-[#8FA8AE]'
                          : seg.benchmarkDifferentialKmh > 0
                            ? 'text-[#FF6B7A]'
                            : 'text-[#35E5AA]'
                      }`}
                    >
                      {seg.benchmarkDifferentialKmh !== null
                        ? `${seg.benchmarkDifferentialKmh > 0 ? '+' : ''}${seg.benchmarkDifferentialKmh} km/h`
                        : 'Unavail.'}
                    </td>
                    <td className="px-2.5 py-2 text-right text-[#CFE0E4]">
                      {seg.evidenceCompletenessPct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
