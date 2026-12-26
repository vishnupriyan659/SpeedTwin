import React, { useMemo, useState } from 'react';
import { DRIVER_RISK_META } from '../../engine/liveDriveNavRoute.js';
import {
  CheckeredFinishIcon,
  FoldedRouteMapIcon,
  HazardStepIcon,
  PlayPauseControlIcon,
  RestartLoopIcon,
} from './LiveDriveIcons.jsx';

const MAX_DIAL_KMH = 100;
const ARC_START_DEG = -205;
const ARC_SPAN_DEG = 230;

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx, cy, r, startDeg, endDeg) {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function formatDistanceRemaining(meters) {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '--';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

function formatElapsedTime(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins === 0) return `${rem}s`;
  return `${mins}m ${rem.toString().padStart(2, '0')}s`;
}

/**
 * Handcrafted Miniature Automotive Speedometer Gauge (230° sweep).
 * Current speed is the dominant focal element with graduated markings,
 * subtle advisory threshold notch, smooth needle pivot, and crisp tabular readout.
 */
function MiniatureSpeedometerGauge({
  speedKmh,
  isSpeedNumeric,
  speedSourceLabel,
  advisoryKmh,
  isBraking,
  reducedMotion,
}) {
  const cx = 64;
  const cy = 62;
  const radius = 48;

  const clampedSpeed = isSpeedNumeric ? Math.max(0, Math.min(MAX_DIAL_KMH, Number(speedKmh) || 0)) : 0;
  const speedRatio = clampedSpeed / MAX_DIAL_KMH;
  const valueAngle = ARC_START_DEG + speedRatio * ARC_SPAN_DEG;

  const advRatio =
    advisoryKmh !== null && advisoryKmh !== undefined
      ? Math.max(0, Math.min(1, Number(advisoryKmh) / MAX_DIAL_KMH))
      : null;
  const advAngle = advRatio !== null ? ARC_START_DEG + advRatio * ARC_SPAN_DEG : null;
  const isOverAdvisory =
    isSpeedNumeric && advisoryKmh !== null && advisoryKmh !== undefined && clampedSpeed > advisoryKmh + 4;

  const trackPath = useMemo(
    () => describeArc(cx, cy, radius, ARC_START_DEG, ARC_START_DEG + ARC_SPAN_DEG),
    []
  );
  const activePath = useMemo(() => {
    if (speedRatio <= 0.01) return '';
    return describeArc(cx, cy, radius, ARC_START_DEG, valueAngle);
  }, [speedRatio, valueAngle]);

  const ticks = useMemo(() => {
    const out = [];
    for (let v = 0; v <= MAX_DIAL_KMH; v += 5) {
      const major = v % 20 === 0;
      const mid = v % 10 === 0 && !major;
      const deg = ARC_START_DEG + (v / MAX_DIAL_KMH) * ARC_SPAN_DEG;
      const pOuter = polarToCartesian(cx, cy, radius - 3, deg);
      const pInner = polarToCartesian(cx, cy, radius - (major ? 11 : mid ? 8.5 : 6), deg);
      out.push({ v, major, pOuter, pInner });
    }
    return out;
  }, []);

  const needleTip = polarToCartesian(cx, cy, radius - 10, valueAngle);
  const needleTail = polarToCartesian(cx, cy, 8, valueAngle + 180);
  const advOuter = advAngle !== null ? polarToCartesian(cx, cy, radius + 3.5, advAngle) : null;
  const advInner = advAngle !== null ? polarToCartesian(cx, cy, radius - 7.5, advAngle) : null;

  return (
    <div className="relative flex h-[96px] w-[128px] shrink-0 items-center justify-center sm:h-[104px] sm:w-[136px]">
      <svg
        viewBox="0 0 128 104"
        className="h-full w-full overflow-visible"
        role="img"
        aria-label={isSpeedNumeric ? `${speedSourceLabel} ${clampedSpeed} km/h` : `${speedSourceLabel} unavailable`}
      >
        {/* Soft recessed dial face */}
        <circle cx={cx} cy={cy} r={radius + 5} fill="#FFF7F4" stroke="#E3A7AF" strokeWidth="1.25" />

        {/* Base graduated arc track */}
        <path
          d={trackPath}
          fill="none"
          stroke="#F4D7D9"
          strokeWidth="6.5"
          strokeLinecap="round"
        />

        {/* Active illuminated speed arc */}
        {activePath && (
          <path
            d={activePath}
            fill="none"
            stroke={isOverAdvisory ? '#B83F59' : isBraking ? '#D97706' : '#452637'}
            strokeWidth="6.5"
            strokeLinecap="round"
          />
        )}

        {/* Graduated scale ticks */}
        {ticks.map((t) => (
          <line
            key={t.v}
            x1={t.pOuter.x}
            y1={t.pOuter.y}
            x2={t.pInner.x}
            y2={t.pInner.y}
            stroke={t.major ? '#452637' : '#A97888'}
            strokeWidth={t.major ? '1.5' : '0.95'}
            strokeLinecap="round"
          />
        ))}

        {/* Advisory threshold notch on the dial rim */}
        {advOuter && advInner && (
          <line
            x1={advOuter.x}
            y1={advOuter.y}
            x2={advInner.x}
            y2={advInner.y}
            stroke="#B83F59"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        )}

        {/* Precision animated speedometer needle */}
        {isSpeedNumeric && (
          <g
            style={{
              transition: reducedMotion ? 'none' : 'transform 130ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <line
              x1={needleTail.x}
              y1={needleTail.y}
              x2={needleTip.x}
              y2={needleTip.y}
              stroke="#B83F59"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx={cx} cy={cy} r="3.4" fill="#452637" stroke="#F5D9A6" strokeWidth="1.4" />
          </g>
        )}
      </svg>

      {/* Dominant Numeric Readout centred in the lower dial aperture */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[3px] flex flex-col items-center leading-none">
        <span
          className={`font-mono font-extrabold tracking-tight tabular-nums ${
            isSpeedNumeric
              ? 'text-[25px] sm:text-[28px] text-[#452637]'
              : 'text-[22px] sm:text-[24px] text-[#8E6476]'
          }`}
        >
          {isSpeedNumeric ? clampedSpeed : '--'}
        </span>
        <span className="mt-0.5 text-[8.5px] font-bold uppercase tracking-[0.06em] text-[#6E4458]">
          {isSpeedNumeric ? 'km/h' : 'No GPS'}
        </span>
        <span className="mt-0.5 text-[8.5px] font-semibold text-[#8E6476]">
          {speedSourceLabel}
        </span>
      </div>
    </div>
  );
}

/**
 * Classic Road-Sign Styled Verified / Recorded Speed Limit Medallion.
 * Strictly honest: displays circular sign ONLY when verified or OSM speed data exists.
 */
function RoadSignLimitMedallion({ verifiedLimit, osmLimit, hasTelemetry }) {
  const hasVerified = verifiedLimit !== null && verifiedLimit !== undefined;
  const hasOsm = osmLimit !== null && osmLimit !== undefined;
  const value = hasVerified ? verifiedLimit : hasOsm ? osmLimit : null;

  return (
    <div className="flex flex-col items-center justify-center gap-1 px-1">
      <div
        className={`flex h-12 w-12 sm:h-[52px] sm:w-[52px] flex-col items-center justify-center rounded-full border-[3.5px] tabular-nums shadow-[inset_0_1px_2px_rgba(69,38,55,0.08)] ${
          hasVerified
            ? 'border-[#B83F59] bg-[#FFFDFB] text-[#452637]'
            : hasOsm
              ? 'border-[#C97B8C] border-dashed bg-[#FFFDFB] text-[#452637]'
              : 'border-[#E3A7AF] bg-[#FFF7F4] text-[#8E6172]'
        }`}
        title={
          hasVerified
            ? 'Verified posted statutory speed limit'
            : hasOsm
              ? 'OpenStreetMap recorded maxspeed tag (pending sign verification)'
              : 'No recorded posted speed limit on this segment'
        }
      >
        <span
          className={`font-mono font-extrabold leading-none ${
            value !== null ? 'text-[17px] sm:text-[18px]' : 'text-[11px] font-semibold'
          }`}
        >
          {value !== null ? value : hasTelemetry ? '—' : '--'}
        </span>
      </div>
      <span className="text-[10px] font-semibold text-[#6E4458] whitespace-nowrap">
        {hasVerified ? 'Posted limit' : hasOsm ? 'OSM tag' : 'No limit sign'}
      </span>
    </div>
  );
}

/**
 * Bottom Miniature Vehicle Instrument Console for SpeedTwin Live Drive.
 */
export default function LiveDriveSpeedConsole({
  route,
  navMode,
  navActive,
  isActivelyPlaying,
  playbackRate,
  onSetPlaybackRate,
  demoDistM,
  demoSpeedKmh,
  isBraking,
  gpsState,
  navState,
  currentSeg,
  activeRisk,
  driverGuidance,
  activeVehMeta,
  hasActiveCorridorTelemetry,
  isPlaybackMode,
  isLiveGpsOffCorridor,
  isLiveGpsDeniedOrError,
  isLiveGpsAcquiring,
  isLiveGpsOnCorridor,
  remainingMinutesEst,
  journeyCompleted,
  journeySummary,
  onTogglePlayPause,
  onRestart,
  onJumpHazard,
  onJumpToHazardById,
  onStartOrEnd,
  onOpenPlanner,
  reducedMotion,
}) {
  const [hoveredHazard, setHoveredHazard] = useState(null);

  const displayedSpeedVal = isPlaybackMode
    ? navActive
      ? demoSpeedKmh
      : 0
    : gpsState.speedKmh;
  const isSpeedNumeric = displayedSpeedVal !== null && displayedSpeedVal !== undefined;
  const speedSourceLabel =
    navMode === 'demo' ? 'Simulated' : navMode === 'replay' ? 'Replay' : 'Live GPS';

  const advisoryKmh =
    !driverGuidance?.numericalGuidanceSuppressed &&
    driverGuidance?.advisorySpeedKmh !== null &&
    driverGuidance?.advisorySpeedKmh !== undefined
      ? driverGuidance.advisorySpeedKmh
      : null;

  const progressPct = Math.max(0, Math.min(100, navState?.progressPct || 0));
  const totalLenM = Math.max(1, route?.totalLengthM || 1);
  const progressHazards = useMemo(() => {
    if (!route?.hazards?.length) return [];
    return route.hazards.map((h) => ({
      ...h,
      pct: Math.max(1, Math.min(99, (h.distM / totalLenM) * 100)),
      riskColor: (DRIVER_RISK_META[h.riskId] || DRIVER_RISK_META.caution).color,
    }));
  }, [route?.hazards, totalLenM]);

  return (
    <div className="pointer-events-auto w-full max-w-[820px] rounded-[22px] border border-[#E3A7AF] bg-[#FFFDFB]/96 px-3.5 py-2.5 sm:px-4.5 sm:py-3 text-[#452637] shadow-[0_14px_38px_rgba(69,38,55,0.18)]">
      {/* Journey Completion Summary Banner (genuine metrics only, miniature finish-line motif) */}
      {journeyCompleted && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#35E5AA]/75 bg-[#F4FBF8] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckeredFinishIcon className="h-6 w-6 shrink-0" />
            <div className="min-w-0">
              <div className="font-serif text-[14.5px] font-semibold text-[#452637] truncate">
                Arrived at {route?.destinationLabel || 'Destination'}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[#6E4458] tabular-nums">
                <span>{(journeySummary?.distanceKm ?? route?.totalLengthKm ?? 0).toFixed(2)} km travelled</span>
                <span aria-hidden="true">·</span>
                <span>{journeySummary?.hazardsPassed ?? route?.hazards?.length ?? 0} mapped hazards navigated</span>
                {journeySummary?.elapsedSec > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatElapsedTime(journeySummary.elapsedSec)} elapsed</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRestart}
              data-sparkle-variant="live"
              className="st-interactive inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#B83F59] px-3 text-[11.5px] font-bold text-[#FFFDFB] hover:bg-[#9E334B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RestartLoopIcon className="h-3.5 w-3.5" />
              <span>Replay</span>
            </button>
            <button
              type="button"
              onClick={onOpenPlanner}
              className="st-interactive inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 text-[11.5px] font-bold text-[#452637] hover:bg-[#FFE5E5] transition-colors cursor-pointer whitespace-nowrap"
            >
              <FoldedRouteMapIcon className="h-3.5 w-3.5" />
              <span>Plan another journey</span>
            </button>
          </div>
        </div>
      )}

      {/* Primary Instrument Row: Speedometer Gauge | Limit + Advisory | Segment & Trip Readout | Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        {/* Left Cluster: Miniature Speedometer + Speed Sign + Safe-Speed Advisory */}
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          <MiniatureSpeedometerGauge
            speedKmh={displayedSpeedVal}
            isSpeedNumeric={isSpeedNumeric}
            speedSourceLabel={speedSourceLabel}
            advisoryKmh={advisoryKmh}
            isBraking={isBraking}
            reducedMotion={reducedMotion}
          />

          <div className="h-14 w-px bg-[#E3A7AF]/55 hidden xs:block" aria-hidden="true" />

          <RoadSignLimitMedallion
            verifiedLimit={driverGuidance?.verifiedPostedLimitKmh}
            osmLimit={driverGuidance?.osmRecordedSpeedKmh}
            hasTelemetry={hasActiveCorridorTelemetry}
          />

          {/* Safe-Speed Advisory Plate */}
          <div
            className="flex flex-col items-center justify-center rounded-xl border px-2.5 py-1.5 min-w-[82px]"
            style={{
              borderColor: driverGuidance?.numericalGuidanceSuppressed ? '#E3A7AF' : activeRisk.border,
              backgroundColor: driverGuidance?.numericalGuidanceSuppressed ? '#FFF7F4' : activeRisk.softBg,
            }}
            title={driverGuidance?.suppressionReason || driverGuidance?.cautionMessage || ''}
          >
            <span
              className="text-[10px] font-bold whitespace-nowrap"
              style={{
                color: driverGuidance?.numericalGuidanceSuppressed ? '#6E4458' : activeRisk.textColor,
              }}
            >
              {driverGuidance?.numericalGuidanceSuppressed ? 'Caution only' : 'Safe advisory'}
            </span>
            <span
              className={`font-mono font-extrabold leading-tight tabular-nums ${
                advisoryKmh !== null ? 'text-[20px] sm:text-[22px] text-[#452637]' : 'text-[11px] text-[#6E4458] py-1'
              }`}
            >
              {driverGuidance?.numericalGuidanceSuppressed
                ? 'Suppressed'
                : advisoryKmh !== null
                  ? advisoryKmh
                  : hasActiveCorridorTelemetry
                    ? 'Caution'
                    : '--'}
            </span>
            <span className="text-[9.5px] font-semibold text-[#6E4458] whitespace-nowrap">
              {advisoryKmh !== null ? `km/h · ${activeVehMeta.shortLabel}` : activeVehMeta.shortLabel}
            </span>
          </div>
        </div>

        {/* Centre Segment Identity, Remaining Distance & ETA (clean unboxed typography) */}
        <div className="min-w-[165px] flex-1">
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-[#FFFDFB]"
              style={{
                backgroundColor: isLiveGpsOffCorridor
                  ? '#B83F59'
                  : isLiveGpsDeniedOrError
                    ? '#FF4D61'
                    : activeRisk.color,
              }}
            />
            <span className="font-serif text-[14.5px] sm:text-[15.5px] font-semibold text-[#452637] truncate">
              {currentSeg
                ? `Segment ${currentSeg.segmentNumber} · ${currentSeg.roadContext}`
                : isLiveGpsOffCorridor
                  ? 'Outside assessed corridor'
                  : isLiveGpsDeniedOrError
                    ? gpsState.message
                    : isLiveGpsAcquiring
                      ? 'Acquiring live GPS…'
                      : 'Route ready'}
            </span>
          </div>

          {driverGuidance?.numericalGuidanceSuppressed && (
            <div className="mt-0.5 text-[11px] font-medium text-[#92400E] truncate">
              {driverGuidance.cautionMessage}
            </div>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[#6E4458] tabular-nums">
            {isLiveGpsOffCorridor ? (
              <>
                <span className="font-semibold text-[#B83F59]">GPS ±{gpsState.accuracyMeters} m</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px] text-[#452637]">
                  {gpsState.rawCoord[1].toFixed(4)}, {gpsState.rawCoord[0].toFixed(4)}
                </span>
              </>
            ) : isLiveGpsDeniedOrError ? (
              <span>Live GPS inactive · No simulated speed shown</span>
            ) : isLiveGpsAcquiring ? (
              <span>Waiting for genuine device GPS coordinates</span>
            ) : (
              <>
                <span className="font-bold" style={{ color: activeRisk.textColor }}>
                  {activeRisk.label}
                </span>
                {isLiveGpsOnCorridor && gpsState.accuracyMeters !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#13795B]">±{gpsState.accuracyMeters} m</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-bold text-[#452637]">
                  {formatDistanceRemaining(navState?.remainingM)} left
                </span>
                {remainingMinutesEst !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#B83F59]">~{remainingMinutesEst} min</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-[#6E4458]">
                  {Math.round(progressPct)}%
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right Primary Journey Control */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onStartOrEnd}
            data-sparkle-variant="live"
            className={`st-interactive st-focus-ring inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              navActive
                ? 'border border-[#E3A7AF] bg-[#FFF5F2] text-[#B83F59] hover:bg-[#FFE5E5]'
                : 'bg-[#B83F59] text-[#FFFDFB] hover:bg-[#9E334B] shadow-[0_6px_16px_rgba(184,63,89,0.24)]'
            }`}
          >
            <span>{navActive ? 'End journey' : 'Start drive'}</span>
          </button>
        </div>
      </div>

      {/* Journey Progress Strip with Champagne Lane Illumination & Real Hazard Pins */}
      {hasActiveCorridorTelemetry && (
        <div className="mt-2.5 pt-2 border-t border-[#E3A7AF]/45">
          <div className="flex items-center justify-between text-[10.5px] text-[#6E4458] mb-1.5 tabular-nums">
            <span className="truncate">
              {hoveredHazard ? (
                <span className="font-semibold text-[#452637]">
                  {hoveredHazard.title} · Seg {hoveredHazard.segmentNumber} ({(hoveredHazard.distM / 1000).toFixed(2)} km)
                </span>
              ) : (
                <span>
                  {((navState?.distM || 0) / 1000).toFixed(2)} km of {(totalLenM / 1000).toFixed(2)} km
                </span>
              )}
            </span>
            <span className="shrink-0 font-medium text-[#8A5D70]">
              {progressHazards.length} mapped hazards
            </span>
          </div>

          <div className="relative h-3.5 flex items-center">
            {/* Highway tarmac rail */}
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#F5E0E1] border border-[#E3A7AF]/60">
              {/* Travelled ribbon with champagne centre lane markings */}
              <div
                className="relative h-full rounded-full bg-[#452637]"
                style={{
                  width: `${progressPct}%`,
                  transition: reducedMotion ? 'none' : 'width 120ms linear',
                }}
              >
                <div
                  className="absolute inset-x-1 top-1/2 h-[1.5px] -translate-y-1/2 opacity-90"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(90deg, #F5D9A6 0 7px, transparent 7px 13px)',
                  }}
                />
              </div>
            </div>

            {/* Real Hazard Markers along the corridor */}
            {progressHazards.map((hz) => {
              const passed = hz.distM < (navState?.distM || 0);
              return (
                <button
                  key={hz.id}
                  type="button"
                  onMouseEnter={() => setHoveredHazard(hz)}
                  onMouseLeave={() => setHoveredHazard(null)}
                  onFocus={() => setHoveredHazard(hz)}
                  onBlur={() => setHoveredHazard(null)}
                  onClick={() => isPlaybackMode && onJumpToHazardById?.(hz.id)}
                  aria-label={`${hz.title} at ${(hz.distM / 1000).toFixed(1)} km`}
                  style={{ left: `${hz.pct}%` }}
                  className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-3.5 w-3.5 items-center justify-center rounded-full transition-transform hover:scale-125 ${
                    isPlaybackMode ? 'cursor-pointer' : 'pointer-events-none'
                  }`}
                >
                  <span
                    className="block h-2 w-2 rounded-full border border-[#FFFDFB] shadow-xs"
                    style={{
                      backgroundColor: passed ? '#B998A4' : hz.riskColor,
                    }}
                  />
                </button>
              );
            })}

            {/* Current vehicle progress jewel */}
            <span
              style={{ left: `${progressPct}%` }}
              className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#452637] bg-[#F5D9A6] shadow-sm"
            />
          </div>
        </div>
      )}

      {/* Playback Controls Row (Demo & Replay Modes) */}
      {isPlaybackMode && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E3A7AF]/45 pt-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePlayPause}
              data-sparkle-variant="live"
              className="st-interactive st-focus-ring inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#B83F59] px-3 text-xs font-bold text-[#FFFDFB] hover:bg-[#9E334B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <PlayPauseControlIcon playing={isActivelyPlaying} className="h-4 w-4" />
              <span>{isActivelyPlaying ? 'Pause' : demoDistM > 5 && !journeyCompleted ? 'Resume' : 'Start'}</span>
            </button>

            <button
              type="button"
              onClick={onRestart}
              title="Restart route from start"
              className="st-interactive st-focus-ring inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-2.5 text-xs font-semibold text-[#452637] hover:bg-[#FFE5E5] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RestartLoopIcon className="h-3.5 w-3.5 text-[#B83F59]" />
              <span className="hidden xs:inline">Restart</span>
            </button>

            <div className="flex items-center overflow-hidden rounded-xl border border-[#E3A7AF] bg-[#FFF5F2]">
              <button
                type="button"
                onClick={() => onJumpHazard('prev')}
                title="Jump to previous hazard"
                aria-label="Previous hazard"
                className="st-interactive st-focus-ring inline-flex h-8 items-center gap-1 border-r border-[#E3A7AF]/70 px-2.5 text-xs font-semibold text-[#452637] hover:bg-[#FFE5E5] transition-colors cursor-pointer whitespace-nowrap"
              >
                <HazardStepIcon direction="prev" className="h-4 w-4 text-[#B83F59]" />
                <span className="hidden md:inline">Prev hazard</span>
              </button>
              <button
                type="button"
                onClick={() => onJumpHazard('next')}
                title="Jump to next hazard"
                aria-label="Next hazard"
                className="st-interactive st-focus-ring inline-flex h-8 items-center gap-1 px-2.5 text-xs font-semibold text-[#452637] hover:bg-[#FFE5E5] transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="hidden sm:inline">Next hazard</span>
                <HazardStepIcon direction="next" className="h-4 w-4 text-[#B83F59]" />
              </button>
            </div>
          </div>

          {/* Segmented Playback Pace Selector: 1x | 2x | 5x */}
          <div
            role="group"
            aria-label="Playback speed"
            className="flex items-center gap-1 rounded-xl border border-[#E3A7AF]/80 bg-[#FFF5F2] p-0.5"
          >
            {[1, 2, 5].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onSetPlaybackRate(rate)}
                className={`st-interactive st-focus-ring h-7 min-w-[34px] rounded-lg px-2 font-mono text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                  playbackRate === rate
                    ? 'bg-[#452637] text-[#F5D9A6] shadow-xs'
                    : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
