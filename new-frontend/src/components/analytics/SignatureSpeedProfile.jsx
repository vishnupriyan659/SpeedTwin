import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { RotateCcw, Eye, EyeOff, Lock, Unlock } from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';

function SpeedProfileTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const seg = payload[0]?.payload;
  if (!seg) return null;

  const meta = DECISION_META[seg.decision] || DECISION_META.CANNOT_ASSESS;
  const diff = seg.benchmarkDifferentialKmh;
  const legalDiff = seg.legalLimitDifferentialKmh;

  return (
    <div className="w-[264px] rounded-xl border border-white/15 bg-[#031A22]/96 p-3 text-xs text-[#F5FAFA] shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div>
          <div className="font-display text-sm font-extrabold tabular-nums">
            Segment {seg.segmentNumber}
          </div>
          <div className="text-[11px] text-[#9BB3B9] tabular-nums">
            {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km · {seg.roadContext}
          </div>
        </div>
        <span
          className="shrink-0 text-[10.5px] font-semibold"
          style={{ color: meta.color }}
        >
          {meta.shortLabel}
        </span>
      </div>

      <div className="mt-2 space-y-1.5 tabular-nums">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[#B7CCD1]">
            <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
            Operating speed (85th)
          </span>
          <span className="font-display font-bold text-[#38BDF8]">
            {seg.operatingSpeedKmh !== null ? `${seg.operatingSpeedKmh} km/h` : 'Unavailable'}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[#B7CCD1]">
            <span className="h-2 w-2 rounded-full bg-[#35E5AA]" />
            Preliminary benchmark
          </span>
          <span className="font-display font-bold text-[#35E5AA]">
            {seg.preliminaryBenchmarkKmh !== null
              ? `${seg.preliminaryBenchmarkKmh} km/h`
              : 'Unavailable'}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[#B7CCD1]">
            <span className="h-[2px] w-2.5 bg-[#D6E6EA]" />
            Verified posted limit
          </span>
          <span className="font-display font-bold text-[#E2EEF0]">
            {seg.recordedPostedLimitKmh !== null
              ? `${seg.recordedPostedLimitKmh} km/h`
              : 'Unknown'}
          </span>
        </div>

        <div className="flex items-center justify-between border-t border-white/8 pt-1.5">
          <span className="text-[#9BB3B9]">Benchmark differential</span>
          <span
            className={`font-display font-bold ${
              diff === null
                ? 'text-[#8FA8AE]'
                : diff > 0
                  ? 'text-[#FF6B7A]'
                  : 'text-[#35E5AA]'
            }`}
          >
            {diff === null ? 'Unavailable' : `${diff > 0 ? '+' : ''}${diff} km/h`}
          </span>
        </div>

        {legalDiff !== null && (
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#9BB3B9]">vs Confirmed posted limit</span>
            <span
              className={`font-display font-semibold ${
                legalDiff > 0 ? 'text-[#FFB547]' : 'text-[#35E5AA]'
              }`}
            >
              {legalDiff > 0 ? `+${legalDiff}` : legalDiff} km/h
            </span>
          </div>
        )}

        <div className="flex items-center justify-between text-[11px]">
          <span className="text-[#9BB3B9]">Evidence completeness</span>
          <span className="font-semibold text-[#F5FAFA]">{seg.evidenceCompletenessPct}%</span>
        </div>
      </div>

      {seg.nearbyLandmarks?.length > 0 && (
        <div className="mt-2 border-t border-white/8 pt-1.5 text-[10.5px] text-[#9BB3B9]">
          Nearby: {seg.nearbyLandmarks.map((l) => l.label).slice(0, 2).join(', ')}
        </div>
      )}

      <div className="mt-1.5 text-[10px] text-[#7D989F]">
        Click point to lock selection and focus map
      </div>
    </div>
  );
}

export default function SignatureSpeedProfile({
  analytics,
  segments,
  compact = false,
  title = 'Corridor Speed Profile by Chainage',
}) {
  const reducedMotion = useReducedMotionPref();
  const totalKm = analytics?.corridor?.lengthKm || 10;

  const [zoomStartKm, setZoomStartKm] = useState(0);
  const [zoomEndKm, setZoomEndKm] = useState(totalKm);
  const [showOperating, setShowOperating] = useState(true);
  const [showBenchmark, setShowBenchmark] = useState(true);
  const [showPosted, setShowPosted] = useState(true);
  const [showExceedance, setShowExceedance] = useState(true);

  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const clearAnalyticsSelection = useAppStore((s) => s.clearAnalyticsSelection);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);

  // Reset chainage zoom whenever corridor changes
  useEffect(() => {
    setZoomStartKm(0);
    setZoomEndKm(totalKm);
  }, [analytics?.corridor?.id, totalKm]);

  const sourceSegments = segments || analytics?.segments || [];

  const visibleData = useMemo(() => {
    return sourceSegments.filter(
      (s) => s.midKm >= zoomStartKm - 0.15 && s.midKm <= zoomEndKm + 0.15
    );
  }, [sourceSegments, zoomStartKm, zoomEndKm]);

  const selectedSegment = useMemo(
    () => sourceSegments.find((s) => s.id === selectedSegmentId) || null,
    [sourceSegments, selectedSegmentId]
  );

  const isZoomed = zoomStartKm > 0.05 || zoomEndKm < totalKm - 0.05;

  const resetZoom = useCallback(() => {
    setZoomStartKm(0);
    setZoomEndKm(totalKm);
  }, [totalKm]);

  const handleMouseMove = useCallback(
    (state) => {
      const idx = state?.activeTooltipIndex;
      if (typeof idx === 'number' && visibleData[idx]) {
        setAnalyticsHoveredSegment(visibleData[idx].id);
      }
    },
    [visibleData, setAnalyticsHoveredSegment]
  );

  const handleMouseLeave = useCallback(() => {
    setAnalyticsHoveredSegment(null);
  }, [setAnalyticsHoveredSegment]);

  const handleChartClick = useCallback(
    (state) => {
      const idx = state?.activeTooltipIndex;
      if (typeof idx === 'number' && visibleData[idx]) {
        const clicked = visibleData[idx];
        if (clicked.id === selectedSegmentId) {
          clearAnalyticsSelection();
        } else {
          setAnalyticsSelectedSegment(clicked.id, { focusMap: true });
        }
      }
    },
    [visibleData, selectedSegmentId, clearAnalyticsSelection, setAnalyticsSelectedSegment]
  );

  const handleKeyDown = useCallback(
    (e) => {
      if (!sourceSegments.length) return;
      if (e.key === 'Escape' && selectedSegmentId) {
        clearAnalyticsSelection();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const currIdx = sourceSegments.findIndex(
          (s) => s.id === (selectedSegmentId || hoveredSegmentId)
        );
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx =
          currIdx === -1
            ? 0
            : Math.max(0, Math.min(sourceSegments.length - 1, currIdx + delta));
        const nextSeg = sourceSegments[nextIdx];
        if (nextSeg) {
          setAnalyticsSelectedSegment(nextSeg.id, { focusMap: true });
        }
      }
    },
    [
      sourceSegments,
      selectedSegmentId,
      hoveredSegmentId,
      clearAnalyticsSelection,
      setAnalyticsSelectedSegment,
    ]
  );

  const hoveredSegment = useMemo(
    () => sourceSegments.find((s) => s.id === hoveredSegmentId) || null,
    [sourceSegments, hoveredSegmentId]
  );

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="Interactive corridor speed profile chart. Use Left and Right arrow keys to step across segments and Escape to clear selection."
      className="st-focus-ring flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#05202A]/90"
    >
      {/* Header & Series Visibility Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">{title}</h3>
            <AnimatePresence>
              {selectedSegment && (
                <motion.button
                  key={selectedSegment.id}
                  type="button"
                  initial={reducedMotion ? false : { opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: MOTION_EASE.out }}
                  onClick={clearAnalyticsSelection}
                  className="st-interactive inline-flex items-center gap-1 rounded-md border border-[#5DF2BC]/35 bg-[#5DF2BC]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#5DF2BC] hover:bg-[#5DF2BC]/20 cursor-pointer"
                  title="Click or press Escape to unlock segment"
                >
                  <Lock className="h-2.5 w-2.5" />
                  <span>Seg {selectedSegment.segmentNumber} locked</span>
                  <Unlock className="h-2.5 w-2.5 opacity-70" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
            Actual chainage scale (km) · Gaps denote unrecorded or missing speed inputs (never
            interpolated)
          </p>
        </div>

        {/* Series Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            {
              key: 'op',
              label: 'Operating (V85)',
              color: '#38BDF8',
              active: showOperating,
              toggle: () => setShowOperating((v) => !v),
            },
            {
              key: 'bench',
              label: 'Benchmark',
              color: '#35E5AA',
              active: showBenchmark,
              toggle: () => setShowBenchmark((v) => !v),
            },
            {
              key: 'posted',
              label: 'Posted limit',
              color: '#D6E6EA',
              dashed: true,
              active: showPosted,
              toggle: () => setShowPosted((v) => !v),
            },
            {
              key: 'exc',
              label: 'Exceedance band',
              color: '#FF4D61',
              active: showExceedance,
              toggle: () => setShowExceedance((v) => !v),
            },
          ].map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={s.toggle}
              aria-pressed={s.active}
              className={`st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                s.active
                  ? 'border-white/14 bg-[#072B36] text-[#E6F2F4]'
                  : 'border-white/6 bg-transparent text-[#78939A] opacity-60'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{
                  backgroundColor: s.active ? s.color : 'transparent',
                  border: `1.5px ${s.dashed ? 'dashed' : 'solid'} ${s.color}`,
                }}
              />
              <span>{s.label}</span>
              {s.active ? (
                <Eye className="h-3 w-3 opacity-60" />
              ) : (
                <EyeOff className="h-3 w-3 opacity-60" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Main Chart Body */}
      <div className={`w-full px-2 pt-3 pb-1 ${compact ? 'h-[285px]' : 'h-[330px] sm:h-[360px]'}`}>
        {visibleData.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-[#8FA8AE]">
            No corridor segments match the active filter or chainage window.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" debounce={50}>
            <ComposedChart
              key={analytics?.corridor?.id || 'corridor-profile'}
              data={visibleData}
              margin={{ top: 12, right: 18, left: 0, bottom: 8 }}
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
              onClick={handleChartClick}
            >
              <CartesianGrid
                stroke="rgba(214, 230, 234, 0.09)"
                strokeDasharray="3 4"
                vertical={false}
              />
              <XAxis
                dataKey="midKm"
                type="number"
                domain={[zoomStartKm, zoomEndKm]}
                allowDataOverflow
                tickFormatter={(v) => `${Number(v).toFixed(1)} km`}
                stroke="#7D989F"
                tick={{ fill: '#9BB3B9', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
              />
              <YAxis
                domain={[20, 100]}
                tickFormatter={(v) => `${v}`}
                width={38}
                stroke="#7D989F"
                tick={{ fill: '#9BB3B9', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                label={{
                  value: 'km/h',
                  angle: -90,
                  position: 'insideLeft',
                  offset: 10,
                  style: { fill: '#7D989F', fontSize: 10 },
                }}
              />
              <Tooltip
                content={<SpeedProfileTooltip />}
                cursor={{ stroke: 'rgba(93, 242, 188, 0.45)', strokeWidth: 1, strokeDasharray: '3 3' }}
              />

              {/* Highlighted Reference Line for Locked or Hovered Segment */}
              {selectedSegment && (
                <ReferenceLine
                  x={selectedSegment.midKm}
                  stroke="#5DF2BC"
                  strokeWidth={1.6}
                  strokeDasharray="3 2"
                />
              )}
              {hoveredSegment && hoveredSegment.id !== selectedSegmentId && (
                <ReferenceLine
                  x={hoveredSegment.midKm}
                  stroke="rgba(255, 255, 255, 0.35)"
                  strokeWidth={1}
                />
              )}

              {/* Restrained Coral Exceedance Area ONLY where Operating > Benchmark */}
              {showExceedance && showOperating && showBenchmark && (
                <Area
                  type="monotone"
                  dataKey="exceedanceBand"
                  fill="rgba(255, 77, 97, 0.18)"
                  stroke="none"
                  connectNulls={false}
                  isAnimationActive={!reducedMotion}
                  animationBegin={140}
                  animationDuration={900}
                  animationEasing="ease-out"
                />
              )}

              {/* Verified Posted Speed Limit (Honest Gaps when Null) */}
              {showPosted && (
                <Line
                  type="stepAfter"
                  dataKey="recordedPostedLimitKmh"
                  name="Verified Posted Limit"
                  stroke="#D6E6EA"
                  strokeWidth={1.6}
                  strokeDasharray="5 4"
                  dot={{ r: 2, fill: '#D6E6EA', strokeWidth: 0 }}
                  activeDot={{ r: 4, fill: '#F5FAFA', stroke: '#031B23', strokeWidth: 1.5 }}
                  connectNulls={false}
                  isAnimationActive={!reducedMotion}
                  animationBegin={80}
                  animationDuration={780}
                  animationEasing="ease-out"
                />
              )}

              {/* Preliminary Engineering Benchmark */}
              {showBenchmark && (
                <Line
                  type="monotone"
                  dataKey="preliminaryBenchmarkKmh"
                  name="Preliminary Benchmark"
                  stroke="#35E5AA"
                  strokeWidth={2.1}
                  dot={false}
                  activeDot={{ r: 4.5, fill: '#35E5AA', stroke: '#031B23', strokeWidth: 1.5 }}
                  connectNulls={false}
                  isAnimationActive={!reducedMotion}
                  animationBegin={40}
                  animationDuration={820}
                  animationEasing="ease-out"
                />
              )}

              {/* Operating Speed (85th Percentile) */}
              {showOperating && (
                <Line
                  type="monotone"
                  dataKey="operatingSpeedKmh"
                  name="Operating Speed"
                  stroke="#38BDF8"
                  strokeWidth={2.4}
                  dot={false}
                  activeDot={{ r: 5, fill: '#38BDF8', stroke: '#031B23', strokeWidth: 1.5 }}
                  connectNulls={false}
                  isAnimationActive={!reducedMotion}
                  animationDuration={880}
                  animationEasing="ease-out"
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Chainage Window Zoom Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 bg-[#031820]/70 px-4 py-2 text-[11px] text-[#9BB3B9]">
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="font-medium text-[#CFE0E4]">
            Chainage window: {zoomStartKm.toFixed(1)}–{zoomEndKm.toFixed(1)} km
          </span>
          <label className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#8FA8AE]">Start</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, totalKm - 0.8)}
              step={0.2}
              value={zoomStartKm}
              onChange={(e) => {
                const v = Number(e.target.value);
                setZoomStartKm(Math.min(v, zoomEndKm - 0.8));
              }}
              aria-label="Zoom start chainage in km"
              className="w-20 sm:w-28 accent-[#5DF2BC]"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#8FA8AE]">End</span>
            <input
              type="range"
              min={0.8}
              max={totalKm}
              step={0.2}
              value={zoomEndKm}
              onChange={(e) => {
                const v = Number(e.target.value);
                setZoomEndKm(Math.max(v, zoomStartKm + 0.8));
              }}
              aria-label="Zoom end chainage in km"
              className="w-20 sm:w-28 accent-[#5DF2BC]"
            />
          </label>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden md:inline text-[10px] text-[#7D989F]">
            Arrow keys step segments · Esc unlocks
          </span>
          {isZoomed && (
            <button
              type="button"
              onClick={resetZoom}
              className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-md border border-[#5DF2BC]/35 bg-[#5DF2BC]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#5DF2BC] hover:bg-[#5DF2BC]/20 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Zoom</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
