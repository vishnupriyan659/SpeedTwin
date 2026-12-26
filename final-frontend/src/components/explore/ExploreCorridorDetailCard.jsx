import React from 'react';
import { motion } from 'motion/react';
import { X, ArrowLeft, Check, AlertCircle, HelpCircle, MapPin } from 'lucide-react';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { LandmarkMapSymbol } from '../MapLandmarkIcons.jsx';

/**
 * Handcrafted miniature roadside warning-triangle sign (Indian IRC diamond/triangle)
 * Used when a safety zone does not map directly to a school, junction, or crossing icon.
 */
function RoadsideWarningIllustration({ severity = 'VERIFY_FIRST', size = 24 }) {
  const isPriority = severity === 'PRIORITY_REVIEW';
  const rim = isPriority ? '#C82841' : '#D97706';
  const fill = isPriority ? '#FFF0F2' : '#FFF8EB';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M12 3.2L21.2 19.2C21.5 19.8 21.1 20.5 20.4 20.5H3.6C2.9 20.5 2.5 19.8 2.8 19.2L12 3.2Z"
        fill={fill}
        stroke={rim}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M12 9.2V13.8" stroke="#452637" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="12" cy="17.1" r="1.2" fill="#452637" />
    </svg>
  );
}

/**
 * Handcrafted Indian highway hairpin / sharp bend warning plate
 */
function SharpBendIllustration({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <rect
        x="2.2"
        y="2.2"
        width="19.6"
        height="19.6"
        rx="5"
        fill="#FFF5E6"
        stroke="#D97706"
        strokeWidth="1.6"
      />
      <path
        d="M8 18V12.5C8 10.2 9.8 8.5 12 8.5H15.5"
        stroke="#452637"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13.3 6.2L16.3 8.5L13.3 10.8"
        stroke="#B83F59"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function getZoneIllustration(zone) {
  const name = (zone?.name || '').toLowerCase();
  if (name.includes('school')) return <LandmarkMapSymbol type="school" size={24} />;
  if (name.includes('hospital') || name.includes('health') || name.includes('clinic')) {
    return <LandmarkMapSymbol type="hospital" size={24} />;
  }
  if (name.includes('junction') || name.includes('crossroad') || name.includes('intersection')) {
    return <LandmarkMapSymbol type="junction" size={24} />;
  }
  if (name.includes('crossing') || name.includes('footpath') || name.includes('pedestrian')) {
    return <LandmarkMapSymbol type="crossing" size={24} />;
  }
  if (name.includes('bus') || name.includes('market') || name.includes('commercial')) {
    return <LandmarkMapSymbol type="bus_stop" size={24} />;
  }
  return <RoadsideWarningIllustration severity={zone?.severity} size={24} />;
}

/**
 * 1. SAFETY REVIEW LOCATIONS — Miniature Illustrated Roadside Journey
 */
function SafetyZonesView({ corridor, activeZoneId, onFocusZone, reducedMotion }) {
  const zones = corridor.safetyZones || [];

  if (zones.length === 0) {
    return (
      <div className="py-5 text-center">
        <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#FFE5E5]">
          <RoadsideWarningIllustration severity="VERIFY_FIRST" size={22} />
        </div>
        <div className="text-[14.5px] font-medium text-[#452637]">
          No multi-segment review zones flagged
        </div>
        <p className="mt-1 text-[13.5px] text-[#6E4458]">
          Inspect individual segments along the road profile below.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="mb-3 flex items-center justify-between text-[13px] text-[#6E4458]">
        <span>Select any stop to focus the highway</span>
        <span className="font-mono font-semibold text-[#452637] tabular-nums">
          {zones.length} {zones.length === 1 ? 'zone' : 'zones'}
        </span>
      </div>

      {/* Dotted roadside spine connecting illustrated review stops */}
      <div className="relative pl-1">
        {zones.length > 1 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[23px] top-6 bottom-6 w-0 border-l-2 border-dashed border-[#D89BA6]"
          />
        )}

        <div className="space-y-2">
          {zones.slice(0, 7).map((zone, idx) => {
            const isPriority = zone.severity === 'PRIORITY_REVIEW';
            const isFocused = activeZoneId === zone.id;
            const tierLabel = isPriority ? 'Priority review' : 'Verify first';
            const tierColor = isPriority ? '#C82841' : '#9A5B06';
            const dotColor = isPriority ? '#FF4D61' : '#FFB547';

            return (
              <motion.button
                key={zone.id}
                type="button"
                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { duration: 0.18, delay: Math.min(idx * 0.04, 0.2), ease: MOTION_EASE.out }
                }
                onClick={() => onFocusZone?.(zone)}
                className={`group st-focus-ring st-champagne-glint relative flex w-full items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left cursor-pointer transition-all duration-150 active:scale-[0.985] ${
                  isFocused
                    ? 'border-[#B83F59] bg-[#FFE5E5]/90 shadow-[0_6px_18px_rgba(184,63,89,0.14)]'
                    : 'border-transparent bg-transparent hover:border-[#E3A7AF] hover:bg-[#FFE5E5]/65'
                }`}
              >
                {/* Illustrated roadside stop medallion */}
                <span className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#E3A7AF]/90 bg-[#FFF5F2] shadow-xs transition-transform duration-150 group-hover:scale-105">
                  {getZoneIllustration(zone)}
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: dotColor }}
                    className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-[#FFF5F2]"
                  />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14.5px] font-semibold leading-snug text-[#452637] group-hover:text-[#9E324A]">
                    {zone.name}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px]">
                    <span className="font-mono font-medium text-[#6E4458] tabular-nums">
                      Seg {zone.startSeg}–{zone.endSeg}
                    </span>
                    <span className="text-[#D89BA6]">·</span>
                    <span style={{ color: tierColor }} className="font-semibold">
                      {tierLabel}
                    </span>
                  </div>
                </div>

                <MapPin
                  className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                    isFocused
                      ? 'text-[#B83F59] scale-110'
                      : 'text-[#9A687A] group-hover:translate-x-0.5 group-hover:text-[#B83F59]'
                  }`}
                />
              </motion.button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * 2. SPEED PROFILE — Miniature Handcrafted Speedometer Instrument
 */
function SpeedProfileView({ corridor, reducedMotion }) {
  const m = corridor.metrics;
  const unassessedCount = m.unassessedCount ?? 0;
  const totalSegs =
    corridor.segmentCount || m.priorityCount + m.verifyCount + m.monitorCount + unassessedCount;
  const opSpeed = m.avgOperatingSpeedKmh ?? null;
  const benchSpeed = m.avgBenchmarkSpeedKmh ?? null;
  const diffSpeed = m.avgSpeedDifferentialKmh ?? null;
  const exceeding = m.speedExceedanceCount || 0;
  const unverified = m.unverifiedLimitCount || 0;

  // Semi-circular dial geometry (0 to 100 km/h across -180deg to 0deg)
  const cx = 130;
  const cy = 114;
  const r = 86;
  const arcLen = Math.PI * r;
  const clampSpeed = (v) => Math.max(0, Math.min(100, Number(v) || 0));
  const opFrac = opSpeed !== null ? clampSpeed(opSpeed) / 100 : 0;
  const benchFrac = benchSpeed !== null ? clampSpeed(benchSpeed) / 100 : 0;

  const speedToPoint = (val, radius) => {
    const rad = Math.PI * (1 - clampSpeed(val) / 100);
    return {
      x: cx + Math.cos(rad) * radius,
      y: cy - Math.sin(rad) * radius,
    };
  };

  const opAngleDeg = -90 + opFrac * 180; // -90 (left) to +90 (right)
  const benchOuter = speedToPoint(benchSpeed ?? 0, r + 11);
  const benchInner = speedToPoint(benchSpeed ?? 0, r - 11);
  const benchDot = speedToPoint(benchSpeed ?? 0, r);

  const ticks = [0, 20, 40, 60, 80, 100];
  const exceedPct = totalSegs > 0 ? Math.min(100, (exceeding / totalSegs) * 100) : 0;
  const unverifiedPct = totalSegs > 0 ? Math.min(100, (unverified / totalSegs) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Semi-circular Miniature Speedometer */}
      <div className="flex flex-col items-center">
        <svg
          viewBox="0 0 260 144"
          className="w-full max-w-[264px] overflow-visible"
          role="img"
          aria-label={`Mean 85th operating speed ${opSpeed ?? 'unavailable'} km/h versus preliminary benchmark ${benchSpeed ?? 'unavailable'} km/h`}
        >
          {/* Base Speedometer Track */}
          <path
            d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
            fill="none"
            stroke="#EED5D9"
            strokeWidth="12"
            strokeLinecap="round"
          />

          {/* Animated Operating Speed Arc */}
          {opSpeed !== null && (
            <motion.path
              d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
              fill="none"
              stroke={diffSpeed !== null && diffSpeed > 0 ? '#B83F59' : '#0E7A56'}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={arcLen}
              initial={reducedMotion ? false : { strokeDashoffset: arcLen }}
              animate={{ strokeDashoffset: arcLen * (1 - opFrac) }}
              transition={
                reducedMotion ? { duration: 0 } : { duration: 0.65, ease: MOTION_EASE.expo }
              }
            />
          )}

          {/* Subtle Speed Scale Ticks & Numerals */}
          {ticks.map((val) => {
            const p1 = speedToPoint(val, r - 14);
            const p2 = speedToPoint(val, r - 20);
            const lbl = speedToPoint(val, r - 31);
            return (
              <g key={val}>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#C998A3"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <text
                  x={lbl.x}
                  y={lbl.y + 3}
                  textAnchor="middle"
                  className="fill-[#9A687A] font-mono text-[9.5px] font-medium"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* Preliminary Benchmark Target Notch (Champagne & Deep Plum) */}
          {benchSpeed !== null && (
            <g>
              <line
                x1={benchInner.x}
                y1={benchInner.y}
                x2={benchOuter.x}
                y2={benchOuter.y}
                stroke="#452637"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <circle
                cx={benchDot.x}
                cy={benchDot.y}
                r="4"
                fill="#F5D9A6"
                stroke="#452637"
                strokeWidth="1.8"
              />
            </g>
          )}

          {/* Animated Needle Indicator (Centered transform group guarantees exact pivot at hub) */}
          {opSpeed !== null && (
            <g transform={`translate(${cx} ${cy})`}>
              <motion.g
                initial={reducedMotion ? false : { rotate: -90 }}
                animate={{ rotate: opAngleDeg }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { duration: 0.72, ease: [0.16, 1, 0.3, 1] }
                }
              >
                {/* Symmetric invisible circle anchors bounding-box center strictly at (0, 0) */}
                <circle cx="0" cy="0" r={r - 18} fill="none" stroke="none" />
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2={-(r - 22)}
                  stroke="#452637"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <circle
                  cx="0"
                  cy={-(r - 22)}
                  r="3.2"
                  fill="#F5D9A6"
                  stroke="#452637"
                  strokeWidth="1.5"
                />
              </motion.g>
            </g>
          )}

          {/* Center Pivot Hub */}
          <circle cx={cx} cy={cy} r="6.5" fill="#452637" />
          <circle cx={cx} cy={cy} r="2.8" fill="#F5D9A6" />
        </svg>

        {/* Primary Operating vs Benchmark Readout */}
        <div className="-mt-1 flex w-full items-end justify-between border-b border-[#E3A7AF]/65 pb-3.5">
          <div>
            <div className="text-[12.5px] font-medium text-[#6E4458]">Mean 85th operating</div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="font-mono text-[28px] font-semibold leading-none tracking-tight text-[#452637] tabular-nums">
                {opSpeed !== null ? opSpeed : '—'}
              </span>
              <span className="text-[13px] font-medium text-[#6E4458]">km/h</span>
            </div>
          </div>

          <div className="text-right">
            <div className="text-[12.5px] font-medium text-[#6E4458]">Benchmark</div>
            <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
              <span className="font-mono text-[22px] font-semibold leading-none text-[#452637] tabular-nums">
                {benchSpeed !== null ? benchSpeed : '—'}
              </span>
              <span className="text-[13px] font-medium text-[#6E4458]">km/h</span>
            </div>
          </div>
        </div>
      </div>

      {/* Actual Speed Differential Callout Line */}
      {diffSpeed !== null && (
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.2, delay: 0.08 }}
          className="flex items-center justify-between rounded-[11px] bg-[#FFE5E5]/75 px-3.5 py-2.5"
        >
          <span className="text-[14px] font-medium text-[#452637]">
            {diffSpeed > 0 ? 'Above preliminary benchmark' : 'Within preliminary benchmark'}
          </span>
          <span
            className={`font-mono text-[18px] font-semibold tabular-nums ${
              diffSpeed > 0 ? 'text-[#C82841]' : 'text-[#0E7A56]'
            }`}
          >
            {diffSpeed > 0 ? '+' : ''}
            {diffSpeed} km/h
          </span>
        </motion.div>
      )}

      {/* Sequential Compact Visual Statistics */}
      <div className="grid grid-cols-2 gap-4 pt-0.5">
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.2, delay: 0.14 }}
        >
          <div className="text-[13px] text-[#6E4458]">Exceeding &gt;10 km/h</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-[26px] font-semibold leading-none text-[#C82841] tabular-nums">
              {exceeding}
            </span>
            <span className="text-[13px] text-[#6E4458]">seg</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EED5D9]">
            <motion.div
              initial={reducedMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.45, delay: 0.18 }}
              style={{ width: `${exceedPct}%`, transformOrigin: 'left' }}
              className="h-full rounded-full bg-[#FF4D61]"
            />
          </div>
        </motion.div>

        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.2, delay: 0.2 }}
        >
          <div className="text-[13px] text-[#6E4458]">Unverified limits</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-[26px] font-semibold leading-none text-[#452637] tabular-nums">
              {unverified}
            </span>
            <span className="font-mono text-[13px] text-[#6E4458] tabular-nums">
              / {totalSegs}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EED5D9]">
            <motion.div
              initial={reducedMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.45, delay: 0.24 }}
              style={{ width: `${unverifiedPct}%`, transformOrigin: 'left' }}
              className="h-full rounded-full bg-[#FFB547]"
            />
          </div>
        </motion.div>
      </div>
    </div>
  );
}

/**
 * 3. EVIDENCE COMPLETENESS — Circular Progress Gauge + Concise Visual Checklist
 */
function EvidenceCompletenessView({ corridor, reducedMotion }) {
  const m = corridor.metrics;
  const pct = Math.min(100, Math.max(0, Number(m.avgEvidencePct) || 0));
  const unassessedCount = m.unassessedCount ?? 0;
  const totalSegs =
    corridor.segmentCount || m.priorityCount + m.verifyCount + m.monitorCount + unassessedCount;
  const opCov = m.operatingSpeedCoveragePct ?? 0;
  const benchCov = m.benchmarkCoveragePct ?? 0;
  const postedKnown = m.postedLimitCount ?? Math.max(0, totalSegs - (m.unverifiedLimitCount || 0));
  const fieldCheckCount = (m.verifyCount || 0) + unassessedCount;

  const r = 42;
  const circ = 2 * Math.PI * r;

  const checklist = [
    {
      id: 'centerline',
      label: 'OSM highway geometry',
      detail: `${totalSegs} segments`,
      status: 'complete',
    },
    {
      id: 'operating-speed',
      label: 'Observed operating speeds',
      detail: `${opCov}% coverage`,
      status: opCov >= 90 ? 'complete' : opCov > 0 ? 'partial' : 'missing',
    },
    {
      id: 'benchmark',
      label: 'Preliminary benchmark',
      detail: `${benchCov}% computed`,
      status: benchCov >= 90 ? 'complete' : benchCov > 0 ? 'partial' : 'missing',
    },
    {
      id: 'posted-limits',
      label: 'Posted speed signage',
      detail: `${postedKnown} of ${totalSegs} recorded`,
      status: postedKnown >= totalSegs ? 'complete' : 'partial',
    },
    {
      id: 'unassessed',
      label: 'Unassessed highway gaps',
      detail:
        unassessedCount > 0 ? `${unassessedCount} need survey` : 'None unassessed',
      status: unassessedCount > 0 ? 'missing' : 'complete',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Circular Progress Indicator + Summary */}
      <div className="flex items-center gap-4 border-b border-[#E3A7AF]/65 pb-4">
        <div className="relative h-[104px] w-[104px] shrink-0">
          <svg viewBox="0 0 104 104" className="h-full w-full -rotate-90" aria-hidden="true">
            {/* Subtle outer champagne compass ticks */}
            <circle
              cx="52"
              cy="52"
              r="49"
              fill="none"
              stroke="#E3A7AF"
              strokeWidth="1"
              strokeDasharray="2 6"
            />
            <circle
              cx="52"
              cy="52"
              r={r}
              fill="none"
              stroke="#EED5D9"
              strokeWidth="8.5"
            />
            <motion.circle
              cx="52"
              cy="52"
              r={r}
              fill="none"
              stroke="#B83F59"
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeDasharray={circ}
              initial={reducedMotion ? false : { strokeDashoffset: circ }}
              animate={{ strokeDashoffset: circ * (1 - pct / 100) }}
              transition={
                reducedMotion ? { duration: 0 } : { duration: 0.65, ease: MOTION_EASE.expo }
              }
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-[26px] font-semibold leading-none text-[#452637] tabular-nums">
              {pct}%
            </span>
            <span className="mt-0.5 text-[10.5px] font-medium text-[#6E4458]">complete</span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-[13px] font-medium text-[#6E4458]">Field verification needed</div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-[26px] font-semibold leading-none text-[#452637] tabular-nums">
              {fieldCheckCount}
            </span>
            <span className="font-mono text-[13.5px] text-[#6E4458] tabular-nums">
              of {totalSegs} seg
            </span>
          </div>
          <div className="text-[12.5px] leading-snug text-[#9A687A]">
            Preliminary screening · not confirmed safety
          </div>
        </div>
      </div>

      {/* Concise Visual Evidence Checklist */}
      <div className="space-y-2.5">
        {checklist.map((row, idx) => (
          <motion.div
            key={row.id}
            initial={reducedMotion ? false : { opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: 0.16, delay: idx * 0.04, ease: MOTION_EASE.out }
            }
            className="flex items-center justify-between gap-3"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {row.status === 'complete' ? (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] bg-[#E6F8F1] text-[#0E7A56]">
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                </span>
              ) : row.status === 'partial' ? (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] bg-[#FFF4DF] text-[#B45309]">
                  <AlertCircle className="h-3.5 w-3.5" strokeWidth={2.2} />
                </span>
              ) : (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] bg-[#F1ECEE] text-[#6E4458]">
                  <HelpCircle className="h-3.5 w-3.5" strokeWidth={2.2} />
                </span>
              )}
              <span className="truncate text-[14px] font-medium text-[#452637]">{row.label}</span>
            </div>

            <span
              className={`shrink-0 font-mono text-[12.5px] font-medium tabular-nums ${
                row.status === 'complete'
                  ? 'text-[#0E7A56]'
                  : row.status === 'partial'
                    ? 'text-[#9A5B06]'
                    : 'text-[#6E4458]'
              }`}
            >
              {row.detail}
            </span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/**
 * 4. CORRIDOR INFRASTRUCTURE — Illustrated Roadside Directory with Map Marker Highlighting
 */
function InfrastructureDirectoryView({
  corridor,
  highlightedInfraCategory,
  onSelectInfraCategory,
  reducedMotion,
}) {
  const ic = corridor.infraCounts || {};
  const categories = [
    {
      id: 'school',
      label: 'Schools',
      count: ic.schools || 0,
      glyph: <LandmarkMapSymbol type="school" size={26} />,
    },
    {
      id: 'hospital',
      label: 'Hospitals',
      count: ic.hospitals || 0,
      glyph: <LandmarkMapSymbol type="hospital" size={26} />,
    },
    {
      id: 'junction',
      label: 'Junctions',
      count: ic.junctions || 0,
      glyph: <LandmarkMapSymbol type="junction" size={26} />,
    },
    {
      id: 'pedestrian',
      label: 'Crossings',
      count: ic.pedestrianCrossings || 0,
      glyph: <LandmarkMapSymbol type="crossing" size={26} />,
    },
    {
      id: 'bus_stop',
      label: 'Bus stops',
      count: ic.busStops || 0,
      glyph: <LandmarkMapSymbol type="bus_stop" size={26} />,
    },
    {
      id: 'sharp_bends',
      label: 'Sharp bends',
      count: ic.sharpCurves || 0,
      glyph: <SharpBendIllustration size={26} />,
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[13px] text-[#6E4458]">
        <span>Select a category to highlight on map</span>
        {highlightedInfraCategory && (
          <button
            type="button"
            onClick={() => onSelectInfraCategory?.(null)}
            className="font-semibold text-[#B83F59] hover:text-[#9E324A] cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {categories.map((cat, idx) => {
          const hasData = cat.count > 0;
          const isActive = highlightedInfraCategory === cat.id;
          return (
            <motion.button
              key={cat.id}
              type="button"
              disabled={!hasData}
              aria-pressed={isActive}
              data-infra-category={cat.id}
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.18, delay: idx * 0.035, ease: MOTION_EASE.out }
              }
              onClick={() => hasData && onSelectInfraCategory?.(isActive ? null : cat.id)}
              className={`group st-focus-ring flex items-center gap-3 rounded-[12px] border px-3 py-3 text-left transition-all duration-150 ${
                !hasData
                  ? 'border-[#E3A7AF]/45 bg-[#FFF5F2]/50 opacity-50 cursor-default'
                  : isActive
                    ? 'border-[#B83F59] bg-[#FFE5E5] shadow-[0_6px_18px_rgba(184,63,89,0.16)] cursor-pointer active:scale-[0.98]'
                    : 'border-[#E3A7AF]/80 bg-[#FFF5F2] hover:border-[#B83F59] hover:bg-[#FFE5E5]/60 cursor-pointer active:scale-[0.98]'
              }`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border transition-transform duration-150 ${
                  isActive
                    ? 'border-[#B83F59]/60 bg-[#FFF5F2] scale-105'
                    : 'border-[#E3A7AF]/70 bg-[#FFE5E5]/45 group-hover:scale-105'
                }`}
              >
                {cat.glyph}
              </span>
              <div className="min-w-0">
                <div className="font-mono text-[24px] font-semibold leading-none text-[#452637] tabular-nums">
                  {cat.count}
                </div>
                <div
                  className={`mt-1 truncate text-[13.5px] font-medium ${
                    isActive ? 'text-[#9E324A]' : 'text-[#6E4458]'
                  }`}
                >
                  {cat.label}
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

const SECTION_META = {
  zones: {
    title: 'Safety review locations',
  },
  speed: {
    title: 'Speed profile',
  },
  evidence: {
    title: 'Evidence completeness',
  },
  infrastructure: {
    title: 'Corridor infrastructure',
  },
};

/**
 * Detached Multi-Level Floating Subdivision Detail Card
 *
 * Renders one spacious, distinct subdivision card beside the stationary Corridor Field Record
 * (desktop) or as a clean drill-down sheet (mobile). Zero fullscreen modals or dark overlays.
 */
export default function ExploreCorridorDetailCard({
  sectionId,
  corridor,
  side = 'left',
  mobile = false,
  activeZoneId = null,
  highlightedInfraCategory = null,
  onFocusZone,
  onSelectInfraCategory,
  onClose,
}) {
  const reducedMotion = useReducedMotionPref();
  const meta = SECTION_META[sectionId];
  if (!corridor || !meta) return null;

  const slideX = side === 'left' ? 12 : -12;

  return (
    <motion.div
      key={`detail-card-${corridor.id}-${sectionId}`}
      role="region"
      aria-label={`${meta.title} for ${corridor.code}`}
      data-corridor-detail-card={sectionId}
      initial={
        reducedMotion
          ? { opacity: 1 }
          : mobile
            ? { opacity: 0, x: 16 }
            : { opacity: 0, x: slideX, scale: 0.985 }
      }
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={
        reducedMotion
          ? { opacity: 0 }
          : mobile
            ? { opacity: 0, x: 12 }
            : { opacity: 0, x: slideX * 0.7, scale: 0.985 }
      }
      transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: MOTION_EASE.expo }}
      className={
        mobile
          ? 'bg-[#FFF5F2] text-[#452637]'
          : 'w-[372px] max-w-[calc(100vw-384px)] overflow-hidden rounded-[16px] border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] shadow-[0_22px_54px_rgba(69,38,55,0.24)]'
      }
    >
      {/* Clean Editorial Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#E3A7AF]/70 bg-[#FFD5D5]/55 px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-2">
          {mobile && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to corridor summary"
              className="st-focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[#452637] hover:bg-[#FFF5F2] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <h3 className="truncate font-editorial text-[18.5px] font-medium leading-tight text-[#452637]">
            {meta.title}
          </h3>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${meta.title}`}
          className="st-focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[#6E4458] hover:bg-[#FFF5F2]/90 hover:text-[#452637] active:scale-95 cursor-pointer transition-all"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Spacious Content Surface */}
      <div className={`${mobile ? 'max-h-[48dvh]' : 'max-h-[min(64dvh,470px)]'} overflow-y-auto st-scroll px-5 py-4`}>
        {sectionId === 'zones' && (
          <SafetyZonesView
            corridor={corridor}
            activeZoneId={activeZoneId}
            onFocusZone={onFocusZone}
            reducedMotion={reducedMotion}
          />
        )}
        {sectionId === 'speed' && (
          <SpeedProfileView corridor={corridor} reducedMotion={reducedMotion} />
        )}
        {sectionId === 'evidence' && (
          <EvidenceCompletenessView corridor={corridor} reducedMotion={reducedMotion} />
        )}
        {sectionId === 'infrastructure' && (
          <InfrastructureDirectoryView
            corridor={corridor}
            highlightedInfraCategory={highlightedInfraCategory}
            onSelectInfraCategory={onSelectInfraCategory}
            reducedMotion={reducedMotion}
          />
        )}
      </div>
    </motion.div>
  );
}
