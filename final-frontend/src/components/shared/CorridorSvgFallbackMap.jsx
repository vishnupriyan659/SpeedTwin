import React, { useMemo } from 'react';
import { getHighlightedRiskColor } from '../../utils/segmentHighlightColor.js';

/**
 * Interactive 2D Geographic SVG Corridor Fallback
 *
 * Rendered automatically whenever WebGL is unavailable or GPU context
 * initialization fails (e.g. sandboxed browsers with GL_VENDOR=Disabled),
 * preserving accurate segment geometry, risk colours, hover/selection sync,
 * landmark positions, Strategy proposal overlays, Explore multi-corridor badges,
 * and Live Drive ego-vehicle tracking without crashing.
 */
export default function CorridorSvgFallbackMap({
  segments = [],
  landmarks = [],
  proposedLines = [],
  corridorLabels = [],
  vehicleCoord = null,
  vehicleHeading = 0,
  hoveredSegmentId = null,
  selectedSegmentId = null,
  onHoverSegment,
  onSelectSegment,
  onSelectCorridor,
  notice = '2D vector corridor view · WebGL unavailable',
}) {
  const projected = useMemo(() => {
    const allCoords = [];
    segments.forEach((seg) => {
      (seg.coordinates || []).forEach((pt) => {
        if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
          allCoords.push(pt);
        }
      });
    });

    const width = 840;
    const height = 460;
    const padX = 64;
    const padY = 54;

    if (allCoords.length === 0) {
      return {
        width,
        height,
        segPaths: [],
        proposalPaths: [],
        landmarkPoints: [],
        corridorMarkers: [],
        vehiclePt: null,
      };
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

    const midLatRad = (((minLat + maxLat) * 0.5) * Math.PI) / 180;
    const cosLat = Math.max(0.25, Math.cos(midLatRad));
    const spanX = Math.max(1e-5, (maxLon - minLon) * cosLat);
    const spanY = Math.max(1e-5, maxLat - minLat);

    const usableW = width - padX * 2;
    const usableH = height - padY * 2;
    const scale = Math.min(usableW / spanX, usableH / spanY);
    const drawnW = spanX * scale;
    const drawnH = spanY * scale;
    const offsetX = padX + (usableW - drawnW) * 0.5;
    const offsetY = padY + (usableH - drawnH) * 0.5;

    const projectPt = ([lon, lat]) => [
      offsetX + (lon - minLon) * cosLat * scale,
      offsetY + (maxLat - lat) * scale,
    ];

    const toPath = (coords) => {
      if (!Array.isArray(coords) || coords.length < 2) return '';
      return coords
        .map((pt, idx) => {
          const [x, y] = projectPt(pt);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
    };

    const segPaths = segments
      .map((seg) => ({
        id: seg.id,
        corridorId: seg.corridorId || null,
        color: seg.color || '#A3AAB8',
        hoverColor: getHighlightedRiskColor(seg.color || '#A3AAB8'),
        dimmed: Boolean(seg.dimmed),
        d: toPath(seg.coordinates),
      }))
      .filter((s) => s.d);

    const proposalPaths = proposedLines
      .map((p, idx) => ({
        key: `${p.segmentId || idx}-${idx}`,
        segmentId: p.segmentId,
        color: p.color || '#38BDF8',
        d: toPath(p.coordinates),
      }))
      .filter((p) => p.d);

    const landmarkPoints = (landmarks || [])
      .filter(
        (lm) =>
          Array.isArray(lm.coordinates) &&
          Number.isFinite(lm.coordinates[0]) &&
          Number.isFinite(lm.coordinates[1])
      )
      .map((lm, idx) => {
        const [x, y] = projectPt(lm.coordinates);
        const color =
          lm.type === 'school'
            ? '#FFB547'
            : lm.type === 'hospital'
              ? '#FF4D61'
              : lm.type === 'junction'
                ? '#35E5AA'
                : '#B83F59';
        return {
          key: `${lm.label || 'lm'}-${idx}`,
          x,
          y,
          color,
          label: lm.label || '',
        };
      });

    const corridorMarkers = (corridorLabels || [])
      .filter(
        (c) =>
          Array.isArray(c.coordinates) &&
          Number.isFinite(c.coordinates[0]) &&
          Number.isFinite(c.coordinates[1])
      )
      .map((c) => {
        const [x, y] = projectPt(c.coordinates);
        return { ...c, x, y };
      });

    let vehiclePt = null;
    if (
      Array.isArray(vehicleCoord) &&
      Number.isFinite(vehicleCoord[0]) &&
      Number.isFinite(vehicleCoord[1])
    ) {
      const [vx, vy] = projectPt(vehicleCoord);
      vehiclePt = { x: vx, y: vy, heading: Number(vehicleHeading) || 0 };
    }

    return {
      width,
      height,
      segPaths,
      proposalPaths,
      landmarkPoints,
      corridorMarkers,
      vehiclePt,
    };
  }, [segments, landmarks, proposedLines, corridorLabels, vehicleCoord, vehicleHeading]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#FFF5F2]">
      <svg
        viewBox={`0 0 ${projected.width} ${projected.height}`}
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full select-none"
        role="img"
        aria-label="Corridor geographic segment map"
      >
        <defs>
          <pattern id="st-svg-grid" width="42" height="42" patternUnits="userSpaceOnUse">
            <path
              d="M 42 0 L 0 0 0 42"
              fill="none"
              stroke="#EED9DC"
              strokeWidth="0.85"
            />
          </pattern>
        </defs>
        <rect width={projected.width} height={projected.height} fill="url(#st-svg-grid)" />

        {/* Subtle warm Deep Berry highway casing */}
        {projected.segPaths.map((seg) => (
          <path
            key={`casing-${seg.id}`}
            d={seg.d}
            fill="none"
            stroke="#452637"
            strokeWidth={
              seg.id === hoveredSegmentId || seg.id === selectedSegmentId ? 11.5 : 8.2
            }
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={seg.dimmed ? 0.16 : 0.7}
          />
        ))}

        {/* Risk-coded corridor segments */}
        {projected.segPaths.map((seg) => {
          const active = seg.id === hoveredSegmentId || seg.id === selectedSegmentId;
          return (
            <path
              key={seg.id}
              d={seg.d}
              fill="none"
              stroke={active ? seg.hoverColor : seg.color}
              strokeWidth={active ? 7.8 : 5.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={seg.dimmed ? 0.24 : 0.96}
              className="cursor-pointer transition-opacity duration-150"
              onMouseEnter={() => onHoverSegment?.(seg.id)}
              onMouseLeave={() => onHoverSegment?.(null)}
              onClick={() => {
                if (seg.corridorId && onSelectCorridor) {
                  onSelectCorridor(seg.corridorId);
                }
                onSelectSegment?.(seg.id);
              }}
            />
          );
        })}

        {/* Strategy proposed intervention dashed overlays */}
        {projected.proposalPaths.map((p) => (
          <path
            key={p.key}
            d={p.d}
            fill="none"
            stroke={p.color}
            strokeWidth="3.2"
            strokeDasharray="7 5"
            strokeLinecap="round"
            className="pointer-events-none"
          />
        ))}

        {/* Landmarks */}
        {projected.landmarkPoints.map((lm) => (
          <g key={lm.key} className="pointer-events-none">
            <circle
              cx={lm.x}
              cy={lm.y}
              r="4.2"
              fill={lm.color}
              stroke="#452637"
              strokeWidth="1.4"
            />
          </g>
        ))}

        {/* Clickable Corridor Badges (Explore multi-corridor mode) */}
        {projected.corridorMarkers.map((c) => (
          <g
            key={c.id}
            transform={`translate(${c.x.toFixed(1)}, ${(c.y - 14).toFixed(1)})`}
            onClick={() => onSelectCorridor?.(c.id)}
            className="cursor-pointer"
          >
            <rect
              x="-34"
              y="-13"
              width="68"
              height="22"
              rx="11"
              fill={c.selected ? '#B83F59' : '#FFF9F7'}
              stroke={c.selected ? '#F5D9A6' : '#E3A7AF'}
              strokeWidth="1.5"
            />
            <text
              x="0"
              y="2"
              textAnchor="middle"
              fill={c.selected ? '#FFF9F7' : '#452637'}
              fontSize="10.5"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              {c.code}
            </text>
          </g>
        ))}

        {/* Live Ego Vehicle Marker (Live Drive 2D fallback) */}
        {projected.vehiclePt && (
          <g
            transform={`translate(${projected.vehiclePt.x.toFixed(1)}, ${projected.vehiclePt.y.toFixed(1)}) rotate(${projected.vehiclePt.heading})`}
          >
            <circle r="13" fill="#B83F59" fillOpacity="0.18" />
            <circle r="7" fill="#FFF9F7" stroke="#B83F59" strokeWidth="2.2" />
            <polygon points="0,-5 3.8,3.5 0,1.5 -3.8,3.5" fill="#B83F59" />
          </g>
        )}
      </svg>

      {notice && (
        <div className="pointer-events-none absolute right-14 top-3 z-10 rounded-full border border-[#E3A7AF]/75 bg-[#FFF9F7]/92 px-3 py-1 text-[10.5px] font-medium text-[#6E4458] shadow-xs">
          {notice}
        </div>
      )}
    </div>
  );
}
