import React, { useMemo } from 'react';
import { getSegmentColour } from '../../adapters/previewDataAdapter.js';

export const SAFETY_TIER_COLORS = {
  PRIORITY_REVIEW: '#FF4D61',
  VERIFY_FIRST: '#FFB547',
  MONITOR: '#35E5AA',
  CANNOT_ASSESS: '#A3AAB8',
};

/**
 * Miniature Highway Shield (Distinct NH arch crest vs SH gantry plate)
 */
export function HighwayShieldMini({ highwayClass = 'NH', code = 'NH', compact = false }) {
  const isNH = highwayClass === 'NH' || String(code).startsWith('NH');
  return (
    <span
      className={`inline-flex items-center gap-1.5 shrink-0 select-none ${
        compact ? 'text-[12px]' : 'text-[13.5px]'
      }`}
    >
      <svg
        width={compact ? 14 : 16}
        height={compact ? 15 : 17}
        viewBox="0 0 16 17"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        {isNH ? (
          <>
            <path
              d="M2 5.4C2 3.1 4.6 1.6 8 1.6C11.4 1.6 14 3.1 14 5.4V10.6C14 13.1 11.4 14.9 8 15.6C4.6 14.9 2 13.1 2 10.6V5.4Z"
              fill="#FFF5F2"
              stroke="#452637"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            <path
              d="M2.6 5.4C2.6 3.6 4.9 2.2 8 2.2C11.1 2.2 13.4 3.6 13.4 5.4V6.6H2.6V5.4Z"
              fill="#F5D9A6"
            />
            <line x1="2.7" y1="6.7" x2="13.3" y2="6.7" stroke="#452637" strokeWidth="1" />
            <path
              d="M5.4 10.2H10.6M6.4 12.4H9.6"
              stroke="#B83F59"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <rect
              x="1.8"
              y="2.2"
              width="12.4"
              height="12.6"
              rx="2.4"
              fill="#FFF5F2"
              stroke="#452637"
              strokeWidth="1.35"
            />
            <rect x="2.4" y="2.8" width="11.2" height="3.8" rx="1.4" fill="#452637" />
            <path
              d="M5 10.2H11M6.2 12.2H9.8"
              stroke="#2C6E58"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
      <span className="font-sign font-bold tracking-[0.04em] text-[#452637] whitespace-nowrap">
        {code}
      </span>
    </span>
  );
}

/**
 * Compact 4-Tier Safety Distribution Ribbon (Proportional horizontal bar)
 */
export function SafetyDistributionRibbon({
  metrics,
  height = 5,
  className = '',
  showTooltipTitle = true,
}) {
  const priority = metrics?.priorityCount || 0;
  const verify = metrics?.verifyCount || 0;
  const monitor = metrics?.monitorCount || 0;
  const unassessed = metrics?.unassessedCount ?? metrics?.cannotAssessCount ?? 0;
  const total = Math.max(1, priority + verify + monitor + unassessed);
  const tiers = [
    { key: 'PRIORITY_REVIEW', label: 'Priority review', count: priority },
    { key: 'VERIFY_FIRST', label: 'Verify first', count: verify },
    { key: 'MONITOR', label: 'Monitor', count: monitor },
    { key: 'CANNOT_ASSESS', label: 'Unassessed', count: unassessed },
  ];

  const titleText = showTooltipTitle
    ? tiers.map((t) => `${t.label}: ${t.count}`).join(' · ')
    : undefined;

  return (
    <div
      title={titleText}
      aria-label={titleText}
      style={{ height: `${height}px` }}
      className={`flex w-full overflow-hidden rounded-[3px] bg-[#EED5D9] ${className}`}
    >
      {tiers.map((t) => {
        if (!t.count) return null;
        return (
          <span
            key={t.key}
            style={{
              width: `${(t.count / total) * 100}%`,
              backgroundColor: SAFETY_TIER_COLORS[t.key],
            }}
            className="h-full border-r border-[#FFF5F2]/70 last:border-r-0"
          />
        );
      })}
    </div>
  );
}

/**
 * Signature Geographical Highway Signboard Marker (Indian Highway Milestone / Gantry Inspired)
 *
 * - Distinct visual silhouettes for National Highways (NH) vs State Highways (SH)
 * - Displays highway code, short route/place name, distance, and compact 4-tier safety ribbon
 * - Miniature twin signpost hardware & subtle champagne edge glint on hover/selection
 * - Strictly ZERO extra hover popup
 */
export const HighwaySignboardMarker = React.memo(function HighwaySignboardMarker({
  corridor,
  selected = false,
  hovered = false,
  dimmed = false,
  detailed = false,
  settled = true,
  staggerIndex = 0,
  onHover,
  onLeave,
  onSelect,
}) {
  const isNH = corridor.highwayClass === 'NH';
  const engaged = selected || hovered;

  const shortPlace = useMemo(() => {
    if (corridor.startLabel && corridor.endLabel) {
      return `${corridor.startLabel} – ${corridor.endLabel}`;
    }
    return corridor.district || corridor.roadName || '';
  }, [corridor.startLabel, corridor.endLabel, corridor.district, corridor.roadName]);

  return (
    <div
      style={{
        transitionDelay: settled ? `${Math.min(staggerIndex * 90, 240)}ms` : '0ms',
      }}
      className={`pointer-events-auto flex flex-col items-center transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        settled ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
      } ${dimmed && !engaged ? 'opacity-55' : 'opacity-100'}`}
    >
      <button
        type="button"
        data-sparkle-variant="highway"
        data-corridor-signboard={corridor.id}
        aria-pressed={selected}
        aria-label={`${corridor.code} ${shortPlace}, ${corridor.lengthKm} km. Select corridor.`}
        onMouseEnter={() => onHover?.(corridor.id)}
        onMouseLeave={() => onLeave?.()}
        onFocus={() => onHover?.(corridor.id)}
        onBlur={() => onLeave?.()}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(corridor.id);
        }}
        className={`group st-focus-ring st-champagne-glint relative overflow-hidden text-left cursor-pointer select-none transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] ${
          isNH ? 'rounded-[10px]' : 'rounded-[8px]'
        } ${
          engaged
            ? '-translate-y-[3px] border-[1.5px] border-[#B83F59] bg-[#FFF5F2] shadow-[0_14px_30px_rgba(69,38,55,0.28),0_0_0_2px_rgba(245,217,166,0.65)]'
            : 'border border-[#452637]/70 bg-[#FFF5F2]/97 shadow-[0_8px_20px_rgba(69,38,55,0.18)] hover:-translate-y-[3px] hover:border-[#B83F59]'
        }`}
      >
        {/* Top Indian-Highway Inspired Crest Strip (NH Champagne-Gold + Berry vs SH Deep Plum + Emerald) */}
        <div
          className={`flex items-center justify-between gap-2.5 px-2.5 py-[3px] border-b ${
            isNH
              ? selected
                ? 'bg-[#B83F59] border-[#9E324A] text-[#FFF8F6]'
                : 'bg-[#F5D9A6] border-[#DFBC81] text-[#452637]'
              : selected
                ? 'bg-[#452637] border-[#2E1724] text-[#FFF8F6]'
                : 'bg-[#452637] border-[#2E1724] text-[#FFF5F2]'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {/* Miniature signpost rivet */}
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                isNH
                  ? selected
                    ? 'bg-[#F5D9A6]'
                    : 'bg-[#B83F59]'
                  : 'bg-[#35E5AA]'
              }`}
            />
            <span className="font-sign text-[13.5px] font-bold leading-none tracking-[0.05em] whitespace-nowrap">
              {corridor.code}
            </span>
          </span>

          <span
            className={`font-mono text-[10px] font-semibold tabular-nums whitespace-nowrap ${
              isNH
                ? selected
                  ? 'text-[#FFE5E5]'
                  : 'text-[#6E4458]'
                : 'text-[#F5D9A6]'
            }`}
          >
            {corridor.lengthKm} km
          </span>
        </div>

        {/* Lower Route Plate */}
        <div className="px-2.5 pt-1.5 pb-1.5 min-w-[144px] max-w-[234px]">
          <div className="font-editorial text-[12px] font-medium leading-tight text-[#452637] truncate">
            {shortPlace}
          </div>
          {detailed && (
            <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-[#6E4458]">
              <span className="truncate">{corridor.district}</span>
              <span className="font-mono tabular-nums shrink-0 text-[#9A687A]">
                {corridor.segmentCount} seg
              </span>
            </div>
          )}

          {/* Subtle 4-tier safety distribution ribbon integrated into signboard base */}
          <SafetyDistributionRibbon
            metrics={corridor.metrics}
            height={3.5}
            className="mt-1.5"
            showTooltipTitle={false}
          />
        </div>
      </button>

      {/* Miniature Twin Highway Signpost Hardware (No white endpoint circle!) */}
      <div className="pointer-events-none flex flex-col items-center">
        <div className="flex items-start gap-5">
          <span
            className={`block h-[7px] w-[1.75px] rounded-b-[1px] transition-colors duration-150 ${
              engaged ? 'bg-[#B83F59]' : 'bg-[#452637]/75'
            }`}
          />
          <span
            className={`block h-[7px] w-[1.75px] rounded-b-[1px] transition-colors duration-150 ${
              engaged ? 'bg-[#B83F59]' : 'bg-[#452637]/75'
            }`}
          />
        </div>
        <span
          className={`-mt-[1px] block h-[3px] w-7 rounded-full transition-colors duration-150 ${
            engaged ? 'bg-[#452637]/45' : 'bg-[#452637]/25'
          }`}
        />
      </div>
    </div>
  );
});

/**
 * Pure-SVG Corridor Route Silhouette generated strictly from authentic corridor GeoJSON coordinates.
 * Zero additional WebGL canvases; used inside Comparison Tray and Comparison Workspace.
 */
export const CorridorRouteSilhouette = React.memo(function CorridorRouteSilhouette({
  corridor,
  width = 160,
  height = 54,
  strokeWidth = 3.2,
  showEndpoints = true,
  className = '',
}) {
  const geometry = useMemo(() => {
    const segs = corridor?.segments || [];
    const fallbackLine = corridor?.corridorLine?.geometry?.coordinates || [];
    const allCoords = [];

    if (segs.length > 0) {
      segs.forEach((s) => {
        (s.coordinates || []).forEach((pt) => {
          if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
            allCoords.push(pt);
          }
        });
      });
    } else {
      fallbackLine.forEach((pt) => {
        if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
          allCoords.push(pt);
        }
      });
    }

    if (allCoords.length < 2) {
      return { paths: [], startPt: null, endPt: null };
    }

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const [lon, lat] of allCoords) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    const padX = Math.max(8, strokeWidth * 2.4);
    const padY = Math.max(8, strokeWidth * 2.4);
    const midLatRad = (((minLat + maxLat) * 0.5) * Math.PI) / 180;
    const cosLat = Math.max(0.25, Math.cos(midLatRad));
    const spanX = Math.max(1e-5, (maxLon - minLon) * cosLat);
    const spanY = Math.max(1e-5, maxLat - minLat);

    const usableW = Math.max(12, width - padX * 2);
    const usableH = Math.max(12, height - padY * 2);
    const scale = Math.min(usableW / spanX, usableH / spanY);
    const drawnW = spanX * scale;
    const drawnH = spanY * scale;
    const offsetX = padX + (usableW - drawnW) * 0.5;
    const offsetY = padY + (usableH - drawnH) * 0.5;

    const project = ([lon, lat]) => [
      offsetX + (lon - minLon) * cosLat * scale,
      offsetY + (maxLat - lat) * scale,
    ];

    const toPath = (coords) =>
      coords
        .map((pt, idx) => {
          const [x, y] = project(pt);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');

    const paths =
      segs.length > 0
        ? segs
            .filter((s) => Array.isArray(s.coordinates) && s.coordinates.length >= 2)
            .map((s) => ({
              id: s.id,
              d: toPath(s.coordinates),
              color: getSegmentColour(s, 'decision', false),
            }))
        : [
            {
              id: corridor.id,
              d: toPath(fallbackLine),
              color: '#B83F59',
            },
          ];

    const startPt = project(allCoords[0]);
    const endPt = project(allCoords[allCoords.length - 1]);

    return { paths, startPt, endPt };
  }, [corridor, width, height, strokeWidth]);

  if (!geometry.paths.length) return null;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      aria-hidden="true"
      className={`overflow-visible shrink-0 ${className}`}
    >
      {/* Crisp Deep Berry road casing */}
      {geometry.paths.map((p) => (
        <path
          key={`c-${p.id}`}
          d={p.d}
          stroke="#452637"
          strokeWidth={strokeWidth + 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.72"
        />
      ))}
      {/* Semantic safety-coded segments */}
      {geometry.paths.map((p) => (
        <path
          key={p.id}
          d={p.d}
          stroke={p.color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {/* Refined miniature kilometer-stone start/end diamonds (zero white circles) */}
      {showEndpoints && geometry.startPt && (
        <rect
          x={geometry.startPt[0] - 2.6}
          y={geometry.startPt[1] - 2.6}
          width="5.2"
          height="5.2"
          rx="1"
          transform={`rotate(45 ${geometry.startPt[0]} ${geometry.startPt[1]})`}
          fill="#F5D9A6"
          stroke="#452637"
          strokeWidth="1.2"
        />
      )}
      {showEndpoints && geometry.endPt && (
        <rect
          x={geometry.endPt[0] - 2.6}
          y={geometry.endPt[1] - 2.6}
          width="5.2"
          height="5.2"
          rx="1"
          transform={`rotate(45 ${geometry.endPt[0]} ${geometry.endPt[1]})`}
          fill="#B83F59"
          stroke="#452637"
          strokeWidth="1.2"
        />
      )}
    </svg>
  );
});

/**
 * Handcrafted Folded Atlas / Discovery Filter Trigger Icon
 */
export function AtlasFoldedMapIcon({ active = false, className = '' }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 overflow-visible transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        active ? 'scale-105' : 'group-hover:scale-105'
      } ${className}`}
    >
      <path
        d="M2.2 4.6L6.4 2.9L11.6 4.7L15.8 3V13.4L11.6 15.1L6.4 13.3L2.2 15V4.6Z"
        fill={active ? '#9E324A' : '#FFE5E5'}
        stroke={active ? '#FFF7F7' : '#452637'}
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path
        d="M6.4 3V13.3M11.6 4.7V15"
        stroke={active ? '#F5D9A6' : '#B83F59'}
        strokeWidth="1.15"
        opacity="0.85"
      />
      <path
        d="M4.1 10.6C6.4 9.2 8.7 8.4 13.4 7"
        stroke={active ? '#FFF7E8' : '#452637'}
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeDasharray="1.8 1.8"
      />
      <circle
        cx="13.5"
        cy="6.9"
        r="1.45"
        fill="#F5D9A6"
        stroke={active ? '#452637' : '#B83F59'}
        strokeWidth="0.9"
      />
    </svg>
  );
}

/**
 * Handcrafted Compass Rose responding directly to real map bearing
 */
export function AtlasCompassIcon({ bearing = 0, active = false }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <circle
        cx="9"
        cy="9"
        r="7.2"
        fill={active ? '#F5D9A6' : '#FFE8EA'}
        stroke="#452637"
        strokeWidth="1.3"
      />
      <path
        d="M9 2.7V4M9 14V15.3M2.7 9H4M14 9H15.3"
        stroke="#452637"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.65"
      />
      <g
        style={{
          transformOrigin: '9px 9px',
          transform: `rotate(${-bearing}deg)`,
          transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <path d="M9 4.2L10.8 9L9 8.2L7.2 9L9 4.2Z" fill="#B83F59" />
        <path d="M9 13.8L7.2 9L9 9.8L10.8 9L9 13.8Z" fill="#452637" />
        <circle cx="9" cy="9" r="1.15" fill="#F5D9A6" stroke="#452637" strokeWidth="0.7" />
      </g>
    </svg>
  );
}

/**
 * Handcrafted Fit-Corridors Framing Emblem
 */
export function AtlasFitNetworkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M2.2 5.2V3.2C2.2 2.65 2.65 2.2 3.2 2.2H5.2M10.8 2.2H12.8C13.35 2.2 13.8 2.65 13.8 3.2V5.2M13.8 10.8V12.8C13.8 13.35 13.35 13.8 12.8 13.8H10.8M5.2 13.8H3.2C2.65 13.8 2.2 13.35 2.2 12.8V10.8"
        stroke="#452637"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M4.6 10.6C6.4 9.5 8.5 8.6 11.4 5.4"
        stroke="#B83F59"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="4.8" cy="10.5" r="1.3" fill="#F5D9A6" stroke="#452637" strokeWidth="0.8" />
      <circle cx="11.2" cy="5.5" r="1.3" fill="#B83F59" stroke="#452637" strokeWidth="0.8" />
    </svg>
  );
}

/**
 * Handcrafted Cartographic Layers Stack Emblem
 */
export function AtlasLayersIcon({ active = false }) {
  const stroke = active ? '#FFF7F7' : '#452637';
  const accent = active ? '#F5D9A6' : '#B83F59';
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M8 2.2L13.8 5.2L8 8.2L2.2 5.2L8 2.2Z"
        fill={active ? '#9E324A' : '#F5D9A6'}
        stroke={stroke}
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path
        d="M2.6 8.3L8 11.1L13.4 8.3"
        stroke={accent}
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M2.6 11.1L8 13.9L13.4 11.1"
        stroke={stroke}
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.8"
      />
    </svg>
  );
}

/**
 * Handcrafted Parallel Highway Comparison Emblem
 */
export function AtlasCompareRoadsIcon({ active = false, size = 16 }) {
  const stroke = active ? '#FFF7F7' : '#452637';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M3.2 13.2C3.6 9.8 5.2 7.2 6.8 2.8"
        stroke={stroke}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M3.2 13.2C3.6 9.8 5.2 7.2 6.8 2.8"
        stroke="#F5D9A6"
        strokeWidth="1"
        strokeDasharray="1.8 2"
        strokeLinecap="round"
      />
      <path
        d="M9.6 13.2C10.5 9.8 11.5 6.8 12.8 2.8"
        stroke={active ? '#F5D9A6' : '#B83F59'}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M9.6 13.2C10.5 9.8 11.5 6.8 12.8 2.8"
        stroke="#FFF7F7"
        strokeWidth="0.9"
        strokeDasharray="1.8 2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Handcrafted Miniature Illustrated Discovery Category Glyphs
 * (Replaces generic SaaS pill chips with warm cartographic road symbols)
 */
export function DiscoveryCategoryGlyph({ presetId, active = false, size = 16 }) {
  const ink = active ? '#FFF7F7' : '#452637';
  const accent = active ? '#F5D9A6' : '#B83F59';

  if (presetId === 'school_frontages') {
    return (
      <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M9 2.6L15.4 7.4H13.8V14.8H4.2V7.4H2.6L9 2.6Z"
          fill={active ? '#9E324A' : '#FFE8EA'}
          stroke={ink}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <path d="M3 7.2L9 2.8L15 7.2" stroke="#FFB547" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="7.6" y="10.4" width="2.8" height="4.2" fill={accent} />
      </svg>
    );
  }

  if (presetId === 'village_approaches') {
    return (
      <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M2.2 14.8L6.2 9.4H11.8L15.8 14.8"
          stroke={ink}
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <path d="M9 14.6V9.8" stroke="#F5D9A6" strokeWidth="1.3" strokeDasharray="1.6 1.6" />
        <path
          d="M3.5 8.4L6.2 5.4L8.8 8.4V10.6H3.5V8.4Z"
          fill={active ? '#F5D9A6' : '#FFE5E5'}
          stroke={ink}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M9.6 7.8L12.1 5.2L14.6 7.8V10.4H9.6V7.8Z"
          fill={active ? '#9E324A' : '#F5D9A6'}
          stroke={ink}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (presetId === 'uncontrolled_junctions') {
    return (
      <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M9 2L16 9L9 16L2 9L9 2Z"
          fill={active ? '#9E324A' : '#F5D9A6'}
          stroke={ink}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <path
          d="M9 13V8.6M9 8.6L6.4 6M9 8.6L11.6 6"
          stroke={ink}
          strokeWidth="1.45"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (presetId === 'pedestrian_zones') {
    return (
      <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M9 2.4L15.6 14.6H2.4L9 2.4Z"
          fill={active ? '#9E324A' : '#FFE8EA'}
          stroke={ink}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <circle cx="9.2" cy="6.8" r="1.1" fill={ink} />
        <path d="M8.8 8.6L7.6 11.4M9.2 9L10.8 10.6" stroke={ink} strokeWidth="1.2" strokeLinecap="round" />
        <path d="M5.6 13H7.2M8.4 13H10M11.2 13H12.8" stroke={accent} strokeWidth="1.25" strokeLinecap="round" />
      </svg>
    );
  }

  if (presetId === 'sharp_bends') {
    return (
      <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M5.2 15V9.6C5.2 7.2 7 5.4 9.5 5.4H13.4"
          stroke={ink}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M11.2 3.2L13.8 5.4L11.2 7.6"
          stroke={accent}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (presetId === 'benchmark_exceedances') {
    return (
      <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M3.2 12.6A6 6 0 1 1 14.8 12.6"
          stroke={ink}
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path d="M9 11.6L12.8 7.2" stroke="#FF4D61" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="9" cy="11.6" r="1.4" fill={accent} stroke={ink} strokeWidth="0.9" />
      </svg>
    );
  }

  // field_verification
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect
        x="3.4"
        y="3"
        width="11.2"
        height="12.4"
        rx="2"
        fill={active ? '#9E324A' : '#FFE8EA'}
        stroke={ink}
        strokeWidth="1.25"
      />
      <path d="M6.6 2.6H11.4" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6.2 8H11.8M6.2 11.2H9.6" stroke={ink} strokeWidth="1.25" strokeLinecap="round" />
      <circle cx="12.2" cy="11.4" r="1.2" fill="#FFB547" />
    </svg>
  );
}
