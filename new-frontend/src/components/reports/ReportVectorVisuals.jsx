import React, { useMemo } from 'react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';

const RISK_STROKE = {
  PRIORITY_REVIEW: '#E11D48',
  VERIFY_FIRST: '#D97706',
  MONITOR: '#0D9488',
  CANNOT_ASSESS: '#64748B',
};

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
    const viewH = 250;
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
      const color = included ? RISK_STROKE[seg.decision] || '#0F766E' : '#CBD5E1';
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
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
        Corridor vector geometry unavailable for this selection.
      </div>
    );
  }

  return (
    <figure className="rounded-lg border border-slate-200 bg-[#F8FAFC] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2">
        <div className="text-[11px] font-bold tracking-wide text-[#0B2230]">
          {corridor?.code} — {corridor?.name} ({corridor?.lengthKm?.toFixed?.(1) ?? corridor?.lengthKm} km)
        </div>
        <div className="text-[10px] font-mono text-slate-500">
          {layout.minLat.toFixed(3)}°N–{layout.maxLat.toFixed(3)}°N · {layout.minLon.toFixed(3)}°E–{layout.maxLon.toFixed(3)}°E
        </div>
      </div>

      <svg
        viewBox={`0 0 ${layout.viewW} ${layout.viewH}`}
        className="w-full h-auto block"
        role="img"
        aria-label={`Vector route illustration for ${corridor?.code || 'highway corridor'}`}
      >
        {/* Subtle geospatial graticule */}
        {[1, 2, 3].map((i) => (
          <g key={i}>
            <line
              x1={(layout.viewW / 4) * i}
              y1={12}
              x2={(layout.viewW / 4) * i}
              y2={layout.viewH - 28}
              stroke="#E2E8F0"
              strokeWidth="0.75"
              strokeDasharray="3 3"
            />
            <line
              x1={18}
              y1={14 + ((layout.viewH - 42) / 4) * i}
              x2={layout.viewW - 18}
              y2={14 + ((layout.viewH - 42) / 4) * i}
              stroke="#E2E8F0"
              strokeWidth="0.75"
              strokeDasharray="3 3"
            />
          </g>
        ))}

        {/* Base highway halo */}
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

        {/* Coloured segment lines */}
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

        {/* Optional highlighted draft intervention dots */}
        {highlightedSegmentIds &&
          layout.paths
            .filter((p) => p.hasHighlight && p.midPt)
            .map((p) => (
              <circle
                key={`${p.id}-pin`}
                cx={p.midPt[0]}
                cy={p.midPt[1]}
                r="4.2"
                fill="#0F766E"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
            ))}

        {/* Start & End corridor chainage pins */}
        {layout.startPt && (
          <g>
            <circle cx={layout.startPt[0]} cy={layout.startPt[1]} r="5" fill="#0B2230" stroke="#FFFFFF" strokeWidth="1.8" />
            <text
              x={layout.startPt[0] + 8}
              y={layout.startPt[1] - 4}
              fontSize="9.5"
              fontWeight="700"
              fill="#0B2230"
            >
              KM 0.0 (Start)
            </text>
          </g>
        )}
        {layout.endPt && (
          <g>
            <circle cx={layout.endPt[0]} cy={layout.endPt[1]} r="5" fill="#0F766E" stroke="#FFFFFF" strokeWidth="1.8" />
            <text
              x={Math.min(layout.viewW - 96, layout.endPt[0] + 8)}
              y={layout.endPt[1] + 12}
              fontSize="9.5"
              fontWeight="700"
              fill="#0F766E"
            >
              KM {(corridor?.lengthKm || 0).toFixed(1)} (End)
            </text>
          </g>
        )}

        {/* North indicator */}
        <g transform={`translate(${layout.viewW - 34}, 24)`}>
          <circle cx="0" cy="0" r="11" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
          <path d="M0,-7 L3.2,2 L0,0.4 L-3.2,2 Z" fill="#0B2230" />
          <text x="0" y="9" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#475569">
            N
          </text>
        </g>
      </svg>

      {/* Legend & Attribution */}
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3.5 py-2 text-[10px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          {['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'].map((key) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-4 rounded-sm"
                style={{ backgroundColor: RISK_STROKE[key] }}
              />
              <span className="font-medium text-slate-700">{DECISION_META[key]?.label || key}</span>
            </span>
          ))}
          {highlightedSegmentIds && highlightedSegmentIds.size > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0F766E] border border-white ring-1 ring-[#0F766E]" />
              <span className="font-medium text-[#0F766E]">Draft intervention segment</span>
            </span>
          )}
        </div>
        <span className="text-[9.5px] text-slate-400">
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
    <figure className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#F8FAFC] px-3.5 py-2">
        <div className="text-[11px] font-bold text-[#0B2230]">
          Chainage Speed Profile — Operating Speed vs Preliminary Benchmark & Verified Posted Limit
        </div>
        <div className="text-[10px] text-slate-500">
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
                stroke="#E2E8F0"
                strokeWidth="0.9"
              />
              <text
                x={chart.padLeft - 7}
                y={y + 3.5}
                textAnchor="end"
                fontSize="9"
                fill="#64748B"
              >
                {v}
              </text>
            </g>
          );
        })}

        {/* Y axis unit label */}
        <text
          x={12}
          y={chart.padTop + chart.plotH / 2}
          textAnchor="middle"
          fontSize="9"
          fontWeight="600"
          fill="#475569"
          transform={`rotate(-90 12 ${chart.padTop + chart.plotH / 2})`}
        >
          km/h
        </text>

        {/* X ticks */}
        {chart.xTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={t.x}
              y1={chart.padTop + chart.plotH}
              x2={t.x}
              y2={chart.padTop + chart.plotH + 4}
              stroke="#94A3B8"
              strokeWidth="1"
            />
            <text
              x={t.x}
              y={chart.padTop + chart.plotH + 16}
              textAnchor="middle"
              fontSize="9"
              fill="#64748B"
            >
              {t.km.toFixed(1)} km
            </text>
          </g>
        ))}

        {/* Axes */}
        <line
          x1={chart.padLeft}
          y1={chart.padTop}
          x2={chart.padLeft}
          y2={chart.padTop + chart.plotH}
          stroke="#94A3B8"
          strokeWidth="1.1"
        />
        <line
          x1={chart.padLeft}
          y1={chart.padTop + chart.plotH}
          x2={chart.viewW - chart.padRight}
          y2={chart.padTop + chart.plotH}
          stroke="#94A3B8"
          strokeWidth="1.1"
        />

        {/* Preliminary benchmark (teal) */}
        {chart.benchmark.dList.map((d, i) => (
          <path
            key={`b-${i}`}
            d={d}
            fill="none"
            stroke="#0F766E"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
        ))}
        {chart.benchmark.ticks.map((pt, i) => (
          <circle key={`bt-${i}`} cx={pt.x} cy={pt.y} r="2.6" fill="#0F766E" />
        ))}

        {/* Operating speed (blue) */}
        {chart.operating.dList.map((d, i) => (
          <path
            key={`o-${i}`}
            d={d}
            fill="none"
            stroke="#0284C7"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
        ))}
        {chart.operating.ticks.map((pt, i) => (
          <circle key={`ot-${i}`} cx={pt.x} cy={pt.y} r="2.8" fill="#0284C7" />
        ))}

        {/* Verified posted speed limit (dashed slate) */}
        {chart.posted.dList.map((d, i) => (
          <path
            key={`p-${i}`}
            d={d}
            fill="none"
            stroke="#334155"
            strokeWidth="1.9"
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
            stroke="#334155"
            strokeWidth="2.2"
          />
        ))}
      </svg>

      <figcaption className="flex flex-wrap items-center gap-4 border-t border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-[10px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-[#0284C7]" />
          <span className="font-semibold text-slate-700">Operating Speed (V85)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-[#0F766E]" />
          <span className="font-semibold text-slate-700">Preliminary Engineering Benchmark</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#334155]" />
          <span className="font-semibold text-slate-700">Verified Posted Limit (gaps = unverified)</span>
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
    <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
        <div className="text-[11px] font-bold text-[#0B2230]">{title}</div>
        {subtitle && <div className="text-[10px] text-slate-500">{subtitle}</div>}
      </div>
      <div className="space-y-2">
        {items.map((item, idx) => {
          const val = Number(item.value) || 0;
          const pct = Math.min(100, (val / maxVal) * 100);
          return (
            <div key={item.id || idx} className="grid grid-cols-[155px_1fr_72px] items-center gap-2.5">
              <div className="truncate text-[10.5px] font-medium text-slate-700" title={item.label}>
                {item.label}
              </div>
              <div className="h-2.5 w-full rounded-sm bg-slate-200 overflow-hidden">
                <div
                  className="h-full rounded-sm"
                  style={{
                    width: `${val > 0 ? Math.max(2, pct) : 0}%`,
                    backgroundColor: item.color || '#0F766E',
                  }}
                />
              </div>
              <div className="text-right font-mono text-[10.5px] font-bold text-[#0B2230]">
                {item.displayValue ?? val}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
