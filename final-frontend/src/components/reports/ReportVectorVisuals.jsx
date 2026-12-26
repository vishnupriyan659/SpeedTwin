import React, { useMemo } from 'react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';

const RISK_STROKE = {
  PRIORITY_REVIEW: '#E11D48',
  VERIFY_FIRST: '#D97706',
  MONITOR: '#0D9488',
  CANNOT_ASSESS: '#64748B',
};

/**
 * Compact architectural route vignette for the A4 dossier full cover page,
 * rendered strictly from authentic OSM corridor coordinates.
 */
export function CoverRouteVignetteSvg({
  corridor,
  allSegments = [],
  includedSegments = [],
}) {
  const layout = useMemo(() => {
    const includedSet = new Set((includedSegments || []).map((s) => s.id));
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    (allSegments || []).forEach((seg) => {
      (seg.coordinates || []).forEach(([lon, lat]) => {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      });
    });

    if (!Number.isFinite(minLon) || maxLon === minLon || maxLat === minLat) {
      return null;
    }

    const viewW = 240;
    const viewH = 128;
    const padX = 18;
    const padY = 16;
    const plotW = viewW - padX * 2;
    const plotH = viewH - padY * 2;
    const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
    const adjLonSpan = (maxLon - minLon) * Math.cos(midLatRad);
    const latSpan = maxLat - minLat;
    const scale = Math.min(plotW / Math.max(adjLonSpan, 1e-6), plotH / Math.max(latSpan, 1e-6));
    const drawnW = adjLonSpan * scale;
    const drawnH = latSpan * scale;
    const offX = padX + (plotW - drawnW) / 2;
    const offY = padY + (plotH - drawnH) / 2;

    const project = ([lon, lat]) => [
      offX + (lon - minLon) * Math.cos(midLatRad) * scale,
      offY + (maxLat - lat) * scale,
    ];

    const paths = (allSegments || []).map((seg) => {
      const pts = (seg.coordinates || []).map(project);
      const d = pts
        .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
        .join(' ');
      const included = includedSet.has(seg.id);
      return {
        id: seg.id,
        d,
        included,
        color: included ? RISK_STROKE[seg.decision] || '#0D9488' : '#CBD5E1',
      };
    });

    const firstCoords = allSegments[0]?.coordinates?.[0];
    const lastSeg = allSegments[allSegments.length - 1];
    const lastCoords = lastSeg?.coordinates?.[lastSeg.coordinates.length - 1];

    return {
      viewW,
      viewH,
      paths,
      startPt: firstCoords ? project(firstCoords) : null,
      endPt: lastCoords ? project(lastCoords) : null,
      minLat,
      maxLat,
      minLon,
      maxLon,
    };
  }, [allSegments, includedSegments]);

  if (!layout) return null;

  return (
    <div className="rounded-xl border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
      <div className="mb-1 flex items-center justify-between text-[8.5px] font-mono text-[#7A5365]">
        <span className="font-bold uppercase tracking-[0.14em] text-[#452637]">
          {corridor?.code} Geometry
        </span>
        <span>{corridor?.lengthKm} km</span>
      </div>
      <svg
        viewBox={`0 0 ${layout.viewW} ${layout.viewH}`}
        className="block h-[108px] w-full"
        role="img"
        aria-label={`Miniature corridor route vignette for ${corridor?.code || 'highway'}`}
      >
        <rect x="0.5" y="0.5" width={layout.viewW - 1} height={layout.viewH - 1} rx="6" fill="#FFFFFF" stroke="#F0E2E5" />
        {[1, 2, 3].map((i) => (
          <line
            key={i}
            x1={(layout.viewW / 4) * i}
            y1={6}
            x2={(layout.viewW / 4) * i}
            y2={layout.viewH - 6}
            stroke="#F3E7EA"
            strokeWidth="0.7"
            strokeDasharray="2 3"
          />
        ))}
        {layout.paths.map((p) => (
          <path
            key={`${p.id}-halo`}
            d={p.d}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={p.included ? 4.8 : 2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {layout.paths.map((p) => (
          <path
            key={p.id}
            d={p.d}
            fill="none"
            stroke={p.color}
            strokeWidth={p.included ? 2.8 : 1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={p.included ? 0.95 : 0.45}
          />
        ))}
        {layout.startPt && (
          <circle cx={layout.startPt[0]} cy={layout.startPt[1]} r="3.4" fill="#452637" stroke="#FFFFFF" strokeWidth="1.2" />
        )}
        {layout.endPt && (
          <circle cx={layout.endPt[0]} cy={layout.endPt[1]} r="3.4" fill="#B83F59" stroke="#FFFFFF" strokeWidth="1.2" />
        )}
      </svg>
      <div className="mt-1 flex items-center justify-between font-mono text-[8px] text-[#8E6576]">
        <span>
          {layout.minLat.toFixed(2)}°N, {layout.minLon.toFixed(2)}°E
        </span>
        <span>OSM WGS-84</span>
      </div>
    </div>
  );
}

/**
 * Print-safe white-background vector map drawn strictly from existing OSM corridor
 * coordinates. Included segments render in full risk colour; excluded segments render
 * softly in light grey for geographical continuity.
 */
export function CorridorRouteSvg({
  corridor,
  allSegments = [],
  includedSegments = [],
  highlightedSegmentIds = null,
}) {
  const layout = useMemo(() => {
    const includedSet = new Set((includedSegments || []).map((s) => s.id));
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    (allSegments || []).forEach((seg) => {
      (seg.coordinates || []).forEach(([lon, lat]) => {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      });
    });

    if (!Number.isFinite(minLon) || maxLon === minLon || maxLat === minLat) {
      return null;
    }

    const viewW = 700;
    const viewH = 248;
    const padX = 40;
    const padTop = 24;
    const padBottom = 38;
    const plotW = viewW - padX * 2;
    const plotH = viewH - padTop - padBottom;

    const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
    const adjLonSpan = (maxLon - minLon) * Math.cos(midLatRad);
    const latSpan = maxLat - minLat;
    const scale = Math.min(plotW / Math.max(adjLonSpan, 1e-6), plotH / Math.max(latSpan, 1e-6));
    const drawnW = adjLonSpan * scale;
    const drawnH = latSpan * scale;
    const offX = padX + (plotW - drawnW) / 2;
    const offY = padTop + (plotH - drawnH) / 2;

    const project = ([lon, lat]) => [
      offX + (lon - minLon) * Math.cos(midLatRad) * scale,
      offY + (maxLat - lat) * scale,
    ];

    const paths = (allSegments || []).map((seg) => {
      const pts = (seg.coordinates || []).map(project);
      const d = pts
        .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
        .join(' ');
      const included = includedSet.has(seg.id);
      const hasHighlight = highlightedSegmentIds ? highlightedSegmentIds.has(seg.id) : false;
      const color = included ? RISK_STROKE[seg.decision] || '#0D9488' : '#CBD5E1';
      return {
        id: seg.id,
        segmentNumber: seg.segmentNumber,
        d,
        included,
        hasHighlight,
        color,
        midPt: pts[Math.floor(pts.length / 2)] || null,
      };
    });

    const firstCoords = allSegments[0]?.coordinates?.[0];
    const lastSeg = allSegments[allSegments.length - 1];
    const lastCoords = lastSeg?.coordinates?.[lastSeg.coordinates.length - 1];

    return {
      viewW,
      viewH,
      paths,
      startPt: firstCoords ? project(firstCoords) : null,
      endPt: lastCoords ? project(lastCoords) : null,
      minLat,
      maxLat,
      minLon,
      maxLon,
    };
  }, [allSegments, includedSegments, highlightedSegmentIds]);

  if (!layout) {
    return (
      <div className="rounded-lg border border-[#EADCE0] bg-[#FFFBF9] px-4 py-8 text-center text-xs text-[#6E4458]">
        Corridor vector geometry unavailable for this selection.
      </div>
    );
  }

  return (
    <figure className="rounded-lg border border-[#EADCE0] bg-[#FFFDFB] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EADCE0] bg-[#FFF9F7] px-3.5 py-2">
        <div className="text-[11px] font-bold tracking-wide text-[#452637]">
          {corridor?.code} — {corridor?.name} ({corridor?.lengthKm?.toFixed?.(1) ?? corridor?.lengthKm} km)
        </div>
        <div className="text-[10px] font-mono text-[#7A5365] tabular-nums">
          {layout.minLat.toFixed(3)}°N–{layout.maxLat.toFixed(3)}°N · {layout.minLon.toFixed(3)}°E–{layout.maxLon.toFixed(3)}°E
        </div>
      </div>

      <svg
        viewBox={`0 0 ${layout.viewW} ${layout.viewH}`}
        className="w-full h-auto block bg-white"
        role="img"
        aria-label={`Vector route illustration for ${corridor?.code || 'highway corridor'}`}
      >
        {[1, 2, 3].map((i) => (
          <g key={i}>
            <line
              x1={(layout.viewW / 4) * i}
              y1={12}
              x2={(layout.viewW / 4) * i}
              y2={layout.viewH - 28}
              stroke="#EFE3E6"
              strokeWidth="0.75"
              strokeDasharray="3 3"
            />
            <line
              x1={18}
              y1={14 + ((layout.viewH - 42) / 4) * i}
              x2={layout.viewW - 18}
              y2={14 + ((layout.viewH - 42) / 4) * i}
              stroke="#EFE3E6"
              strokeWidth="0.75"
              strokeDasharray="3 3"
            />
          </g>
        ))}

        {layout.paths.map((p) => (
          <path
            key={`${p.id}-halo`}
            d={p.d}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={p.included ? 6.5 : 3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}

        {layout.paths.map((p) => (
          <path
            key={p.id}
            d={p.d}
            fill="none"
            stroke={p.color}
            strokeWidth={p.hasHighlight ? 5.2 : p.included ? 3.8 : 2}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={p.included ? 0.96 : 0.45}
          />
        ))}

        {highlightedSegmentIds &&
          layout.paths
            .filter((p) => p.hasHighlight && p.midPt)
            .map((p) => (
              <circle
                key={`${p.id}-pin`}
                cx={p.midPt[0]}
                cy={p.midPt[1]}
                r="4.2"
                fill="#B83F59"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
            ))}

        {layout.startPt && (
          <g>
            <circle cx={layout.startPt[0]} cy={layout.startPt[1]} r="5" fill="#452637" stroke="#FFFFFF" strokeWidth="1.8" />
            <text
              x={layout.startPt[0] + 8}
              y={layout.startPt[1] - 4}
              fontSize="9.5"
              fontWeight="700"
              fill="#452637"
            >
              KM 0.0 (Start)
            </text>
          </g>
        )}
        {layout.endPt && (
          <g>
            <circle cx={layout.endPt[0]} cy={layout.endPt[1]} r="5" fill="#B83F59" stroke="#FFFFFF" strokeWidth="1.8" />
            <text
              x={Math.min(layout.viewW - 96, layout.endPt[0] + 8)}
              y={layout.endPt[1] + 12}
              fontSize="9.5"
              fontWeight="700"
              fill="#B83F59"
            >
              KM {(corridor?.lengthKm || 0).toFixed(1)} (End)
            </text>
          </g>
        )}

        <g transform={`translate(${layout.viewW - 34}, 24)`}>
          <circle cx="0" cy="0" r="11" fill="#FFFDFB" stroke="#E3C8CE" strokeWidth="1" />
          <path d="M0,-7 L3.2,2 L0,0.4 L-3.2,2 Z" fill="#452637" />
          <text x="0" y="9" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#6E4458">
            N
          </text>
        </g>
      </svg>

      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EADCE0] bg-[#FFF9F7] px-3.5 py-2 text-[10px] text-[#6E4458]">
        <div className="flex flex-wrap items-center gap-3">
          {['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'].map((key) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-4 rounded-sm"
                style={{ backgroundColor: RISK_STROKE[key] }}
              />
              <span className="font-medium text-[#452637]">{DECISION_META[key]?.label || key}</span>
            </span>
          ))}
          {highlightedSegmentIds && highlightedSegmentIds.size > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#B83F59] border border-white ring-1 ring-[#B83F59]" />
              <span className="font-medium text-[#B83F59]">Draft intervention segment</span>
            </span>
          )}
        </div>
        <span className="text-[9.5px] text-[#8E6576]">
          Geometry: © OpenStreetMap contributors (WGS-84)
        </span>
      </figcaption>
    </figure>
  );
}

/**
 * Chainage-scaled vector speed profile that NEVER draws connecting lines across
 * excluded segments or null/unverified posted speed limits.
 */
export function SpeedProfileSvg({ corridor, includedSegments = [] }) {
  const chart = useMemo(() => {
    const segs = [...(includedSegments || [])].sort((a, b) => a.segmentNumber - b.segmentNumber);
    const maxKm = Math.max(corridor?.lengthKm || 1, ...segs.map((s) => s.endKm || 0));
    const viewW = 700;
    const viewH = 205;
    const padLeft = 46;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 34;
    const plotW = viewW - padLeft - padRight;
    const plotH = viewH - padTop - padBottom;
    const minY = 20;
    const maxY = 100;

    const mapX = (km) => padLeft + (km / maxKm) * plotW;
    const mapY = (speed) => padTop + plotH - ((speed - minY) / (maxY - minY)) * plotH;

    const buildSegments = (key, allowIsolatedTicks = false) => {
      const paths = [];
      const ticks = [];
      let currentRun = [];
      let prevSeg = null;

      segs.forEach((seg) => {
        const val = seg[key];
        const valid = typeof val === 'number' && Number.isFinite(val);
        if (!valid) {
          if (currentRun.length >= 2) paths.push(currentRun);
          else if (currentRun.length === 1 && allowIsolatedTicks) ticks.push(currentRun[0]);
          currentRun = [];
          prevSeg = null;
          return;
        }
        const pt = { x: mapX(seg.midKm), y: mapY(val), seg };
        if (prevSeg && seg.segmentNumber - prevSeg.segmentNumber === 1) {
          currentRun.push(pt);
        } else {
          if (currentRun.length >= 2) paths.push(currentRun);
          else if (currentRun.length === 1 && allowIsolatedTicks) ticks.push(currentRun[0]);
          currentRun = [pt];
        }
        prevSeg = seg;
      });

      if (currentRun.length >= 2) paths.push(currentRun);
      else if (currentRun.length === 1 && allowIsolatedTicks) ticks.push(currentRun[0]);

      return {
        dList: paths.map((run) =>
          run.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')
        ),
        ticks,
      };
    };

    const operating = buildSegments('operatingSpeedKmh', true);
    const benchmark = buildSegments('preliminaryBenchmarkKmh', true);
    const posted = buildSegments('recordedPostedLimitKmh', true);

    const xTicks = [];
    const tickCount = 5;
    for (let i = 0; i <= tickCount; i += 1) {
      const km = (maxKm / tickCount) * i;
      xTicks.push({ km, x: mapX(km) });
    }

    return {
      viewW,
      viewH,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      mapY,
      xTicks,
      operating,
      benchmark,
      posted,
    };
  }, [corridor, includedSegments]);

  return (
    <figure className="rounded-lg border border-[#EADCE0] bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EADCE0] bg-[#FFF9F7] px-3.5 py-2">
        <div className="text-[11px] font-bold text-[#452637]">
          Chainage Speed Profile — Operating Speed vs Preliminary Benchmark &amp; Verified Posted Limit
        </div>
        <div className="text-[10px] text-[#7A5365]">
          Gaps reflect excluded segments or unverified posted limits
        </div>
      </div>

      <svg
        viewBox={`0 0 ${chart.viewW} ${chart.viewH}`}
        className="w-full h-auto block"
        role="img"
        aria-label="Chainage-based speed profile chart"
      >
        {[20, 40, 60, 80, 100].map((v) => {
          const y = chart.mapY(v);
          return (
            <g key={v}>
              <line
                x1={chart.padLeft}
                y1={y}
                x2={chart.viewW - chart.padRight}
                y2={y}
                stroke="#F1E5E8"
                strokeWidth="0.9"
              />
              <text
                x={chart.padLeft - 7}
                y={y + 3.5}
                textAnchor="end"
                fontSize="9"
                fill="#7A5365"
              >
                {v}
              </text>
            </g>
          );
        })}

        <text
          x={12}
          y={chart.padTop + chart.plotH / 2}
          textAnchor="middle"
          fontSize="9"
          fontWeight="600"
          fill="#6E4458"
          transform={`rotate(-90 12 ${chart.padTop + chart.plotH / 2})`}
        >
          km/h
        </text>

        {chart.xTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={t.x}
              y1={chart.padTop + chart.plotH}
              x2={t.x}
              y2={chart.padTop + chart.plotH + 4}
              stroke="#B98D9C"
              strokeWidth="1"
            />
            <text
              x={t.x}
              y={chart.padTop + chart.plotH + 16}
              textAnchor="middle"
              fontSize="9"
              fill="#7A5365"
            >
              {t.km.toFixed(1)} km
            </text>
          </g>
        ))}

        <line
          x1={chart.padLeft}
          y1={chart.padTop}
          x2={chart.padLeft}
          y2={chart.padTop + chart.plotH}
          stroke="#B98D9C"
          strokeWidth="1.1"
        />
        <line
          x1={chart.padLeft}
          y1={chart.padTop + chart.plotH}
          x2={chart.viewW - chart.padRight}
          y2={chart.padTop + chart.plotH}
          stroke="#B98D9C"
          strokeWidth="1.1"
        />

        {chart.benchmark.dList.map((d, i) => (
          <path
            key={`b-${i}`}
            d={d}
            fill="none"
            stroke="#0D9488"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
        ))}
        {chart.benchmark.ticks.map((pt, i) => (
          <circle key={`bt-${i}`} cx={pt.x} cy={pt.y} r="2.6" fill="#0D9488" />
        ))}

        {chart.operating.dList.map((d, i) => (
          <path
            key={`o-${i}`}
            d={d}
            fill="none"
            stroke="#B83F59"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
        ))}
        {chart.operating.ticks.map((pt, i) => (
          <circle key={`ot-${i}`} cx={pt.x} cy={pt.y} r="2.8" fill="#B83F59" />
        ))}

        {chart.posted.dList.map((d, i) => (
          <path
            key={`p-${i}`}
            d={d}
            fill="none"
            stroke="#452637"
            strokeWidth="1.8"
            strokeDasharray="5 3"
          />
        ))}
        {chart.posted.ticks.map((pt, i) => (
          <line
            key={`pt-${i}`}
            x1={pt.x - 4}
            y1={pt.y}
            x2={pt.x + 4}
            y2={pt.y}
            stroke="#452637"
            strokeWidth="2.1"
          />
        ))}
      </svg>

      <figcaption className="flex flex-wrap items-center gap-4 border-t border-[#EADCE0] bg-[#FFF9F7] px-3.5 py-2 text-[10px] text-[#6E4458]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-[#B83F59]" />
          <span className="font-semibold text-[#452637]">Operating Speed (V85)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-[#0D9488]" />
          <span className="font-semibold text-[#452637]">Preliminary Engineering Benchmark</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#452637]" />
          <span className="font-semibold text-[#452637]">Verified Posted Limit (gaps = unverified)</span>
        </span>
      </figcaption>
    </figure>
  );
}

/**
 * Clean print-friendly horizontal bar chart for risk categories, differentials,
 * evidence bands, intervention budgets, and uncertainty spreads.
 */
export function MiniBarChartSvg({ title, subtitle, items = [] }) {
  const maxVal = Math.max(1, ...items.map((i) => Number(i.value) || 0));

  return (
    <div className="rounded-lg border border-[#EADCE0] bg-[#FFFBF9] p-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
        <div className="text-[11px] font-bold text-[#452637]">{title}</div>
        {subtitle && <div className="text-[10px] text-[#7A5365]">{subtitle}</div>}
      </div>
      <div className="space-y-2">
        {items.map((item, idx) => {
          const val = Number(item.value) || 0;
          const pct = Math.min(100, (val / maxVal) * 100);
          return (
            <div key={item.id || idx} className="grid grid-cols-[160px_1fr_76px] items-center gap-2.5">
              <div className="truncate text-[10.5px] font-medium text-[#452637]" title={item.label}>
                {item.label}
              </div>
              <div className="h-2.5 w-full rounded-sm bg-[#F2E6E9] overflow-hidden">
                <div
                  className="h-full rounded-sm"
                  style={{
                    width: `${val > 0 ? Math.max(2, pct) : 0}%`,
                    backgroundColor: item.color || '#0D9488',
                  }}
                />
              </div>
              <div className="text-right font-mono text-[10.5px] font-bold text-[#452637] tabular-nums">
                {item.displayValue ?? val}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
