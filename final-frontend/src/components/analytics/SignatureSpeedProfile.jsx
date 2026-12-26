import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceDot,
} from 'recharts';
import { RotateCcw } from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import { useAnalyticsStudio } from './AnalyticsContext.jsx';
import {
  InspectLensButton,
  LocateMapButton,
  SegmentNavArrows,
} from './AnalyticsControls.jsx';

const NULL_TOOLTIP_RENDERER = () => null;

/**
 * PRECISION SPEED ENGINEERING INSTRUMENT (Primary Home: Speed Intelligence)
 * - Unboxed drafting composition with calibrated chainage ruler and speed scale
 * - Direct right-edge series labels (Operating V85, Safe Benchmark, Verified Posted)
 * - Zero shaded hover bands, zero floating tooltips covering curves:
 *   fine dashed tracking hairline + circular active point + dedicated external readout
 * - Click pins segment selection until dismissed or replaced
 */
export default function SignatureSpeedProfile({
  analytics,
  segments = null,
  heightClass = 'h-[320px] sm:h-[360px]',
}) {
  const reducedMotion = useReducedMotionPref();
  const { locateOnMap, openSegmentInspector } = useAnalyticsStudio();

  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);

  const [showBand, setShowBand] = useState(true);
  const [showPosted, setShowPosted] = useState(true);
  const [showLandmarks, setShowLandmarks] = useState(true);
  const [pinnedSegId, setPinnedSegId] = useState(null);

  const sourceSegments = segments || analytics?.segments || [];
  const totalKm = Math.max(0.5, analytics?.corridor?.lengthKm || 10);

  const chartData = useMemo(() => {
    return sourceSegments.map((s) => ({
      id: s.id,
      segmentNumber: s.segmentNumber,
      midKm: Number(s.midKm.toFixed(2)),
      startKm: s.startKm,
      endKm: s.endKm,
      roadContext: s.roadContext,
      decision: s.decision,
      operatingSpeedKmh: s.operatingSpeedKmh,
      preliminaryBenchmarkKmh: s.preliminaryBenchmarkKmh,
      recordedPostedLimitKmh: s.recordedPostedLimitKmh,
      benchmarkDifferentialKmh: s.benchmarkDifferentialKmh,
      uncertaintySpreadKmh: s.uncertaintySpreadKmh,
      confidenceBand:
        Array.isArray(s.confidenceIntervalKmh) && s.confidenceIntervalKmh.length === 2
          ? [s.confidenceIntervalKmh[0], s.confidenceIntervalKmh[1]]
          : null,
    }));
  }, [sourceSegments]);

  const landmarkMarkers = useMemo(() => {
    if (!showLandmarks || !analytics?.landmarks?.length) return [];
    const segByNum = new Map(sourceSegments.map((s) => [s.segmentNumber, s]));
    const placed = [];
    analytics.landmarks.forEach((lm) => {
      const seg = segByNum.get(lm.segmentNumber);
      if (!seg) return;
      if (placed.some((p) => Math.abs(p.km - seg.midKm) < totalKm * 0.16)) return;
      placed.push({ id: lm.id, km: Number(seg.midKm.toFixed(2)), label: lm.label });
    });
    return placed.slice(0, 4);
  }, [showLandmarks, analytics?.landmarks, sourceSegments, totalKm]);

  const activePoint = useMemo(() => {
    const lookupId = hoveredSegmentId || pinnedSegId || selectedSegmentId;
    if (lookupId) {
      const match = chartData.find((d) => d.id === lookupId);
      if (match) return match;
    }
    return chartData[0] || null;
  }, [chartData, hoveredSegmentId, pinnedSegId, selectedSegmentId]);

  const activeIdx = useMemo(() => {
    if (!activePoint) return -1;
    return chartData.findIndex((d) => d.id === activePoint.id);
  }, [chartData, activePoint]);

  const pinnedPoint = useMemo(() => {
    const id = pinnedSegId || selectedSegmentId;
    return id ? chartData.find((d) => d.id === id) || null : null;
  }, [chartData, pinnedSegId, selectedSegmentId]);

  // Last valid points for clean direct line labels along the right edge
  const lastOp = [...chartData].reverse().find((d) => typeof d.operatingSpeedKmh === 'number');
  const lastBench = [...chartData].reverse().find((d) => typeof d.preliminaryBenchmarkKmh === 'number');

  const handleLocateActive = () => {
    if (!activePoint) return;
    locateOnMap({
      segmentId: activePoint.id,
      visualMode: 'exceedance',
      title: `Segment ${activePoint.segmentNumber} · Speed Alignment`,
      contextNote: `${activePoint.startKm.toFixed(2)}–${activePoint.endKm.toFixed(2)} km · ${activePoint.roadContext}`,
    });
  };

  return (
    <div className="space-y-3">
      {/* External Precision Telemetry Strip (Zero Tooltip Clutter, Zero Layout Shift) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3A7AF]/55 pb-3 tabular-nums">
        <div aria-live="polite" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 min-w-0">
          {activePoint ? (
            <>
              <span className="font-mono text-[16px] font-bold text-[#452637]">
                Seg {activePoint.segmentNumber}
              </span>
              <span className="font-mono text-[12.5px] text-[#8F6074]">
                {activePoint.startKm.toFixed(2)}–{activePoint.endKm.toFixed(2)} km
              </span>
              <span className="text-[13.5px] text-[#6E4458] truncate max-w-[210px]">
                {activePoint.roadContext}
              </span>
              <span
                className="text-[12.5px] font-semibold"
                style={{ color: DECISION_META[activePoint.decision]?.color }}
              >
                {DECISION_META[activePoint.decision]?.shortLabel}
              </span>
            </>
          ) : (
            <span className="text-[13.5px] text-[#8F6074]">No speed segments match active filter</span>
          )}
        </div>

        {/* Dedicated Numeric Readouts + Controls */}
        {activePoint && (
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-4 font-mono text-[13.5px]">
              <span>
                <span className="font-sans text-[12px] text-[#6E4458]">V85 </span>
                <strong className="text-[#0284C7]">
                  {activePoint.operatingSpeedKmh !== null ? `${activePoint.operatingSpeedKmh}` : '—'}
                </strong>
              </span>
              <span>
                <span className="font-sans text-[12px] text-[#6E4458]">Bench </span>
                <strong className="text-[#0E7A56]">
                  {activePoint.preliminaryBenchmarkKmh !== null ? `${activePoint.preliminaryBenchmarkKmh}` : '—'}
                </strong>
              </span>
              <span>
                <span className="font-sans text-[12px] text-[#6E4458]">Posted </span>
                <strong className="text-[#B83F59]">
                  {activePoint.recordedPostedLimitKmh !== null ? `${activePoint.recordedPostedLimitKmh}` : 'Unver.'}
                </strong>
              </span>
              <span>
                <span className="font-sans text-[12px] text-[#6E4458]">Δ </span>
                <strong
                  className={
                    activePoint.benchmarkDifferentialKmh > 0 ? 'text-[#D12E47]' : 'text-[#0E7A56]'
                  }
                >
                  {activePoint.benchmarkDifferentialKmh !== null
                    ? `${activePoint.benchmarkDifferentialKmh > 0 ? '+' : ''}${activePoint.benchmarkDifferentialKmh}`
                    : '—'}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <SegmentNavArrows
                disablePrev={activeIdx <= 0}
                disableNext={activeIdx < 0 || activeIdx >= chartData.length - 1}
                onPrev={() => {
                  if (activeIdx > 0) {
                    const prev = chartData[activeIdx - 1];
                    setPinnedSegId(prev.id);
                    setAnalyticsSelectedSegment(prev.id, { focusMap: false });
                  }
                }}
                onNext={() => {
                  if (activeIdx >= 0 && activeIdx < chartData.length - 1) {
                    const next = chartData[activeIdx + 1];
                    setPinnedSegId(next.id);
                    setAnalyticsSelectedSegment(next.id, { focusMap: false });
                  }
                }}
              />
              <LocateMapButton compact label="Locate" onClick={handleLocateActive} />
              <InspectLensButton
                compact
                label="Details"
                onClick={() => openSegmentInspector(activePoint.id)}
              />
              {pinnedSegId && (
                <button
                  type="button"
                  onClick={() => setPinnedSegId(null)}
                  aria-label="Unpin selected segment"
                  title="Unpin selection"
                  className="st-focus-ring flex h-7 w-7 items-center justify-center rounded-[8px] border border-[#E3A7AF] bg-[#FFFDFB] text-[#8F6074] hover:text-[#B83F59] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Drafting-Paper Plot Stage with Subtle Layer Toggles */}
      <div className="rounded-[16px] bg-[#FFFDFB] px-3 pt-3 pb-2 ring-1 ring-[#E3A7AF]/55">
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-1 text-[12px]">
          <div className="flex flex-wrap items-center gap-4 text-[#5B374A]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-[2.5px] w-4 rounded-full bg-[#0284C7]" />
              Operating (V85)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-[2.5px] w-4 rounded-full bg-[#0E7A56]" />
              Safe Benchmark
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-4 border-t-2 border-dashed border-[#B83F59]" />
              Verified Posted
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-3.5 rounded-[2px] bg-[#FFB547]/28 border border-[#B45309]/40" />
              Screening Band
            </span>
          </div>

          <div className="flex items-center gap-1">
            {[
              { id: 'band', label: 'Band', active: showBand, toggle: () => setShowBand((v) => !v) },
              { id: 'posted', label: 'Posted', active: showPosted, toggle: () => setShowPosted((v) => !v) },
              { id: 'landmarks', label: 'Landmarks', active: showLandmarks, toggle: () => setShowLandmarks((v) => !v) },
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                aria-pressed={btn.active}
                onClick={btn.toggle}
                className={`st-focus-ring rounded-[6px] px-2 py-0.5 text-[11.5px] font-semibold cursor-pointer transition-colors ${
                  btn.active
                    ? 'bg-[#FFF0EC] text-[#B83F59]'
                    : 'text-[#8F6074] hover:text-[#452637]'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        <div className={`${heightClass} w-full`}>
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[14px] text-[#6E4458]">
              No corridor segments match the current filter.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%" debounce={40}>
              <ComposedChart
                key={`${analytics?.corridor?.id}-${chartData.length}`}
                data={chartData}
                margin={{ top: 18, right: 64, bottom: 14, left: 0 }}
                onMouseMove={(state) => {
                  const idx = state?.activeTooltipIndex;
                  if (typeof idx === 'number' && chartData[idx]) {
                    setAnalyticsHoveredSegment(chartData[idx].id);
                  }
                }}
                onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                onClick={(state) => {
                  const idx = state?.activeTooltipIndex;
                  if (typeof idx === 'number' && chartData[idx]) {
                    const seg = chartData[idx];
                    setPinnedSegId((prev) => (prev === seg.id ? null : seg.id));
                    setAnalyticsSelectedSegment(seg.id, { focusMap: true });
                  }
                }}
              >
                <CartesianGrid stroke="rgba(184, 63, 89, 0.1)" strokeDasharray="2 4" vertical={false} />

                {landmarkMarkers.map((lm) => (
                  <ReferenceLine
                    key={lm.id}
                    x={lm.km}
                    stroke="rgba(184, 63, 89, 0.2)"
                    strokeDasharray="2 4"
                    label={{
                      value: lm.label.slice(0, 14),
                      position: 'top',
                      fill: '#8F6074',
                      fontSize: 10.5,
                    }}
                  />
                ))}

                <XAxis
                  dataKey="midKm"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  tickFormatter={(v) => `${Number(v).toFixed(1)} km`}
                  tick={{ fill: '#6E4458', fontSize: 11.5 }}
                  axisLine={{ stroke: 'rgba(227, 167, 175, 0.75)' }}
                  tickLine={{ stroke: '#D49AA4' }}
                />
                <YAxis
                  domain={[20, 100]}
                  unit=" km/h"
                  width={62}
                  tick={{ fill: '#6E4458', fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />

                {/* Fine dashed tracking line ONLY — ZERO shaded rectangle, ZERO floating tooltip */}
                <Tooltip
                  content={NULL_TOOLTIP_RENDERER}
                  cursor={{ stroke: '#B83F59', strokeWidth: 1.1, strokeDasharray: '2 3', strokeOpacity: 0.6 }}
                  isAnimationActive={false}
                />

                {showBand && (
                  <Area
                    type="monotone"
                    dataKey="confidenceBand"
                    fill="#FFB547"
                    fillOpacity={0.14}
                    stroke="none"
                    connectNulls
                    isAnimationActive={false}
                  />
                )}

                <Line
                  type="monotone"
                  dataKey="preliminaryBenchmarkKmh"
                  stroke="#0E7A56"
                  strokeWidth={2.2}
                  dot={false}
                  activeDot={{ r: 4.8, fill: '#0E7A56', stroke: '#FFFDFB', strokeWidth: 2 }}
                  connectNulls
                  isAnimationActive={!reducedMotion}
                  animationDuration={500}
                />

                <Line
                  type="monotone"
                  dataKey="operatingSpeedKmh"
                  stroke="#0284C7"
                  strokeWidth={2.6}
                  dot={false}
                  activeDot={{ r: 5.2, fill: '#0284C7', stroke: '#FFFDFB', strokeWidth: 2 }}
                  connectNulls
                  isAnimationActive={!reducedMotion}
                  animationDuration={560}
                />

                {showPosted && (
                  <Line
                    type="stepAfter"
                    dataKey="recordedPostedLimitKmh"
                    stroke="#B83F59"
                    strokeWidth={1.9}
                    strokeDasharray="6 4"
                    dot={false}
                    activeDot={{ r: 4.5, fill: '#B83F59', stroke: '#FFFDFB', strokeWidth: 2 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                )}

                {/* Direct Right-Edge Series Labels */}
                {lastOp && (
                  <ReferenceDot
                    x={lastOp.midKm}
                    y={lastOp.operatingSpeedKmh}
                    r={0}
                    label={{
                      value: `V85 ${lastOp.operatingSpeedKmh}`,
                      position: 'right',
                      fill: '#0284C7',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  />
                )}
                {lastBench && (
                  <ReferenceDot
                    x={lastBench.midKm}
                    y={lastBench.preliminaryBenchmarkKmh}
                    r={0}
                    label={{
                      value: `Bench ${lastBench.preliminaryBenchmarkKmh}`,
                      position: 'right',
                      fill: '#0E7A56',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  />
                )}

                {/* Champagne Road-Reflector Pin on Selected/Pinned Segment */}
                {pinnedPoint && pinnedPoint.operatingSpeedKmh !== null && (
                  <>
                    <ReferenceLine
                      x={pinnedPoint.midKm}
                      stroke="#B83F59"
                      strokeOpacity={0.35}
                      strokeWidth={1.3}
                    />
                    <ReferenceDot
                      x={pinnedPoint.midKm}
                      y={pinnedPoint.operatingSpeedKmh}
                      r={6.5}
                      fill="#F5D9A6"
                      stroke="#B83F59"
                      strokeWidth={2.1}
                    />
                  </>
                )}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
