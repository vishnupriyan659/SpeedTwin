import React, { useEffect, useMemo, useState } from 'react';
import { X, Plus, Minus } from 'lucide-react';
import { getSegmentColour } from '../../adapters/previewDataAdapter.js';
import { getHighlightedRiskColor } from '../../utils/segmentHighlightColor.js';
import { LandmarkMapSymbol } from '../MapLandmarkIcons.jsx';
import {
  AtlasLayersIcon,
  HighwaySignboardMarker,
} from './ExploreAtlasGraphics.jsx';
import ExploreLayersMenu from './ExploreLayersMenu.jsx';

function matchesFallbackInfraCategory(type, category) {
  if (!category) return false;
  if (category === 'pedestrian') return type === 'pedestrian' || type === 'crossing';
  if (category === 'sharp_bends') return type === 'roundabout';
  return type === category;
}

/**
 * Interactive 2D Explore Road Atlas Fallback
 *
 * Activated automatically whenever WebGL is unavailable on the host device.
 * Renders authentic Tamil Nadu corridor GeoJSON geometry, signature HighwaySignboardMarker
 * plaques, clickable illustrated LandmarkMapSymbol pins, interactive segment hover/selection
 * synchronized with ExploreCorridorProfile, and full search/filter focus markers.
 */
export default function ExploreFallbackAtlas({
  corridors = [],
  filteredCorridors = [],
  cameraRequest = null,
  selectedCorridorId = null,
  hoveredCorridorId = null,
  hoveredSegmentId = null,
  selectedSegmentId = null,
  focusedFeature = null,
  previewLocation = null,
  highlightedInfraCategory = null,
  filters,
  layers,
  onHoverCorridor,
  onSelectCorridor,
  onHoverSegment,
  onSelectSegment,
  onClearFocus,
}) {
  const [zoomScale, setZoomScale] = useState(1);
  const [layersOpen, setLayersOpen] = useState(false);
  const [clickedLandmark, setClickedLandmark] = useState(null);

  // Honor unified Fit camera requests seamlessly in 2D fallback mode
  useEffect(() => {
    if (!cameraRequest?.seq) return;
    if (cameraRequest.type === 'fitAvailable' || cameraRequest.type === 'fitCorridor') {
      setZoomScale(1);
      setClickedLandmark(null);
    }
  }, [cameraRequest?.seq, cameraRequest?.type]);

  const activeList = useMemo(
    () => (filteredCorridors.length ? filteredCorridors : corridors),
    [filteredCorridors, corridors]
  );

  const focusCorridor = useMemo(
    () => activeList.find((c) => c.id === selectedCorridorId) || null,
    [activeList, selectedCorridorId]
  );

  // Frame either the selected corridor or the combined NH-332 + SH-58 network
  const projection = useMemo(() => {
    const viewW = 1000;
    const viewH = 620;
    const targetList = focusCorridor ? [focusCorridor] : activeList;
    const allCoords = [];

    targetList.forEach((c) => {
      (c.segments || []).forEach((seg) => {
        (seg.coordinates || []).forEach((pt) => {
          if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
            allCoords.push(pt);
          }
        });
      });
    });

    if (allCoords.length < 2) {
      return { viewW, viewH, project: () => [500, 310], segPaths: [], signboards: [], landmarks: [] };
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

    const padX = focusCorridor ? 165 : 195;
    const padY = focusCorridor ? 130 : 140;
    const midLatRad = (((minLat + maxLat) * 0.5) * Math.PI) / 180;
    const cosLat = Math.max(0.25, Math.cos(midLatRad));
    const spanX = Math.max(0.015, (maxLon - minLon) * cosLat);
    const spanY = Math.max(0.015, maxLat - minLat);

    const usableW = viewW - padX * 2;
    const usableH = viewH - padY * 2;
    const baseScale = Math.min(usableW / spanX, usableH / spanY) * zoomScale;
    const centerLon = (minLon + maxLon) * 0.5;
    const centerLat = (minLat + maxLat) * 0.5;

    const project = ([lon, lat]) => [
      viewW * 0.5 + (lon - centerLon) * cosLat * baseScale,
      viewH * 0.5 + (centerLat - lat) * baseScale,
    ];

    const toPath = (coords) =>
      (coords || [])
        .map((pt, idx) => {
          const [x, y] = project(pt);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');

    const activePreset = filters?.ruralPreset || 'all';
    const RURAL_PRESET_TAG_KEY = {
      school_frontages: 'schoolFrontage',
      village_approaches: 'villageApproach',
      uncontrolled_junctions: 'uncontrolledJunction',
      pedestrian_zones: 'pedestrianZone',
      sharp_bends: 'sharpBend',
      benchmark_exceedances: 'benchmarkExceedance',
      field_verification: 'fieldVerification',
    };
    const matchesPreset = (seg) => {
      if (activePreset === 'all') return true;
      const tags = seg?.ruralTags;
      if (!tags) return false;
      if (tags instanceof Set) return tags.has(activePreset);
      if (Array.isArray(tags)) return tags.includes(activePreset);
      const key = RURAL_PRESET_TAG_KEY[activePreset];
      return key ? Boolean(tags[key]) : Boolean(tags[activePreset]);
    };
    const isTierVisible = (decision) => {
      if (!layers) return true;
      if (decision === 'PRIORITY_REVIEW') return layers.priorityReview !== false;
      if (decision === 'VERIFY_FIRST') return layers.verifyFirst !== false;
      if (decision === 'MONITOR') return layers.monitor !== false;
      if (decision === 'CANNOT_ASSESS') return layers.unassessed !== false;
      return true;
    };

    const segPaths = [];
    activeList.forEach((c) => {
      const isSelCorridor = selectedCorridorId === c.id;
      const isDimmed = Boolean(selectedCorridorId && !isSelCorridor);
      (c.segments || []).forEach((seg) => {
        const presetMatch = matchesPreset(seg);
        const color = isTierVisible(seg.decision)
          ? getSegmentColour(seg, 'decision', false)
          : '#D6C4C8';
        segPaths.push({
          id: seg.id,
          corridorId: c.id,
          seg,
          color,
          hoverColor: getHighlightedRiskColor(color),
          d: toPath(seg.coordinates),
          dimmed: isDimmed || (activePreset !== 'all' && !presetMatch),
        });
      });
    });

    const signboards = activeList.map((c, idx) => {
      const anchor = c.centerGps || c.startCoord;
      const [x, y] = project(anchor);
      return {
        corridor: c,
        xPct: Math.max(14, Math.min(82, (x / viewW) * 100)),
        yPct: Math.max(18, Math.min(78, (y / viewH) * 100)),
        idx,
      };
    });

    const landmarks = [];
    const showLandmarksFor = focusCorridor
      ? [focusCorridor]
      : activePreset !== 'all'
        ? activeList
        : [];
    showLandmarksFor.forEach((c) => {
      (c.landmarks || []).forEach((lm) => {
        if (!Array.isArray(lm.gpsPos)) return;
        const isInfraHit =
          Boolean(highlightedInfraCategory) &&
          selectedCorridorId === c.id &&
          matchesFallbackInfraCategory(lm.type, highlightedInfraCategory);
        if (!isInfraHit) {
          if (activePreset === 'school_frontages' && lm.type !== 'school') return;
          if (activePreset === 'uncontrolled_junctions' && lm.type !== 'junction') return;
          if (activePreset === 'pedestrian_zones' && lm.type !== 'crossing' && lm.type !== 'pedestrian') return;
          if (lm.type === 'school' && layers && !layers.schools) return;
          if (lm.type === 'hospital' && layers && !layers.hospitals) return;
          if (lm.type === 'junction' && layers && !layers.junctions) return;
          if ((lm.type === 'crossing' || lm.type === 'pedestrian') && layers && !layers.pedestrianCrossings) return;
          if (lm.type === 'bus_stop' && layers && !layers.busStops) return;
        }
        const [x, y] = project(lm.gpsPos);
        if (x < 40 || x > viewW - 40 || y < 50 || y > viewH - 50) return;
        landmarks.push({
          ...lm,
          corridorId: c.id,
          corridorCode: c.code,
          isInfraHighlighted: isInfraHit,
          xPct: (x / viewW) * 100,
          yPct: (y / viewH) * 100,
        });
      });

      // Also surface sharp bends when highlighted from the Infrastructure directory
      if (highlightedInfraCategory === 'sharp_bends' && selectedCorridorId === c.id) {
        (c.segments || [])
          .filter((s) => s.isSharpCurve && Array.isArray(s.gpsMid))
          .slice(0, 10)
          .forEach((seg) => {
            const [x, y] = project(seg.gpsMid);
            if (x < 40 || x > viewW - 40 || y < 50 || y > viewH - 50) return;
            landmarks.push({
              id: `fb-curve-${seg.id}`,
              type: 'roundabout',
              label: `Sharp bend ${seg.curvatureDeg}°`,
              detail: `${c.code} Seg ${seg.segmentNumber} · OSM centerline bend`,
              segmentNumber: seg.segmentNumber,
              corridorId: c.id,
              corridorCode: c.code,
              isInfraHighlighted: true,
              xPct: (x / viewW) * 100,
              yPct: (y / viewH) * 100,
            });
          });
      }
    });

    return { viewW, viewH, project, segPaths, signboards, landmarks };
  }, [activeList, focusCorridor, zoomScale, filters, layers, selectedCorridorId, highlightedInfraCategory]);

  const previewPt = useMemo(() => {
    if (!previewLocation?.coords) return null;
    const [x, y] = projection.project(previewLocation.coords);
    return {
      xPct: Math.max(8, Math.min(92, (x / projection.viewW) * 100)),
      yPct: Math.max(12, Math.min(88, (y / projection.viewH) * 100)),
    };
  }, [previewLocation, projection]);

  const focusPt = useMemo(() => {
    if (!focusedFeature?.coords) return null;
    const [x, y] = projection.project(focusedFeature.coords);
    return {
      xPct: Math.max(10, Math.min(90, (x / projection.viewW) * 100)),
      yPct: Math.max(14, Math.min(86, (y / projection.viewH) * 100)),
    };
  }, [focusedFeature, projection]);

  return (
    <div
      onClick={() => {
        setClickedLandmark(null);
        if (selectedCorridorId || focusedFeature) onClearFocus?.();
      }}
      className="relative h-full w-full overflow-hidden bg-[#F7ECEA] select-none"
    >
      {/* Authentic 2D Geographic Corridor Vector Canvas */}
      <svg
        viewBox={`0 0 ${projection.viewW} ${projection.viewH}`}
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
        role="img"
        aria-label="Tamil Nadu geographical road atlas 2D fallback"
      >
        <defs>
          <pattern id="st-atlas-graticule" width="56" height="56" patternUnits="userSpaceOnUse">
            <path d="M 56 0 L 0 0 0 56" fill="none" stroke="#E7CFD3" strokeWidth="0.8" />
          </pattern>
        </defs>
        <rect width={projection.viewW} height={projection.viewH} fill="url(#st-atlas-graticule)" />

        {/* Subtle Deep Berry Road Casings */}
        {projection.segPaths.map((seg) => {
          const active =
            seg.id === hoveredSegmentId ||
            seg.id === selectedSegmentId ||
            seg.corridorId === hoveredCorridorId;
          return (
            <path
              key={`casing-${seg.id}`}
              d={seg.d}
              fill="none"
              stroke="#452637"
              strokeWidth={active ? 11.5 : 8.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={seg.dimmed ? 0.16 : 0.72}
            />
          );
        })}

        {/* Semantic Risk-Coded Corridor Segments */}
        {projection.segPaths.map((seg) => {
          const isSegActive = seg.id === hoveredSegmentId || seg.id === selectedSegmentId;
          const isCorridorHover = seg.corridorId === hoveredCorridorId;
          return (
            <path
              key={seg.id}
              d={seg.d}
              fill="none"
              stroke={isSegActive || isCorridorHover ? seg.hoverColor : seg.color}
              strokeWidth={isSegActive ? 8.2 : isCorridorHover ? 6.8 : 5.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={seg.dimmed ? 0.24 : 0.98}
              className="cursor-pointer transition-opacity duration-150"
              onMouseEnter={() => {
                onHoverCorridor?.(seg.corridorId);
                if (selectedCorridorId === seg.corridorId) onHoverSegment?.(seg.id);
              }}
              onMouseLeave={() => {
                onHoverCorridor?.(null);
                onHoverSegment?.(null);
              }}
              onClick={(e) => {
                e.stopPropagation();
                setClickedLandmark(null);
                if (selectedCorridorId !== seg.corridorId) {
                  onSelectCorridor?.(seg.corridorId);
                } else {
                  onSelectSegment?.(seg.seg);
                }
              }}
            />
          );
        })}
      </svg>

      {/* Signature Highway Signboard Markers (Positioned cleanly over real corridor coordinates) */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {projection.signboards.map(({ corridor, xPct, yPct, idx }) => {
          const isSel = selectedCorridorId === corridor.id;
          const isHov = hoveredCorridorId === corridor.id;
          if (focusCorridor && !isSel) return null;
          return (
            <div
              key={`fb-sign-${corridor.id}`}
              style={{ left: `${xPct}%`, top: `${yPct}%` }}
              className="absolute -translate-x-1/2 -translate-y-[118%]"
            >
              <HighwaySignboardMarker
                corridor={corridor}
                selected={isSel}
                hovered={isHov}
                dimmed={Boolean(
                  (hoveredCorridorId && !isHov) || (selectedCorridorId && !isSel)
                )}
                detailed={!focusCorridor}
                settled
                staggerIndex={idx}
                onHover={(cid) => {
                  onHoverCorridor?.(cid);
                  window.dispatchEvent(new CustomEvent('speedtwin:cursor-headlight'));
                }}
                onLeave={() => onHoverCorridor?.(null)}
                onSelect={(cid) => {
                  setClickedLandmark(null);
                  onSelectCorridor?.(cid);
                }}
              />
            </div>
          );
        })}

        {/* Click-Only Illustrated Landmark Symbols */}
        {projection.landmarks.slice(0, 16).map((lm) => {
          const isInfraHit = Boolean(lm.isInfraHighlighted);
          const isInfraDimmed = Boolean(highlightedInfraCategory) && !isInfraHit;
          return (
            <div
              key={`fb-lm-${lm.id}`}
              style={{ left: `${lm.xPct}%`, top: `${lm.yPct}%` }}
              className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150 ${
                isInfraHit ? 'z-20' : ''
              } ${isInfraDimmed ? 'opacity-35' : 'opacity-100'}`}
            >
              <button
                type="button"
                aria-label={`${lm.label}, ${lm.corridorCode}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setClickedLandmark(lm);
                }}
                className={`st-focus-ring flex h-7 w-7 items-center justify-center rounded-[8px] border bg-[#FFF5F2]/96 shadow-md hover:-translate-y-0.5 hover:border-[#B83F59] cursor-pointer transition-transform ${
                  isInfraHit
                    ? 'scale-115 border-[#B83F59] ring-2 ring-[#F5D9A6]'
                    : 'border-[#E3A7AF]'
                }`}
              >
                <LandmarkMapSymbol type={lm.type} size={18} active={isInfraHit} />
              </button>
            </div>
          );
        })}

        {/* Click-Only Landmark Contextual Detail Card */}
        {clickedLandmark && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${Math.max(16, Math.min(84, clickedLandmark.xPct))}%`,
              top: `${Math.max(18, Math.min(78, clickedLandmark.yPct))}%`,
            }}
            className="pointer-events-auto absolute z-30 -translate-x-1/2 -translate-y-[118%] w-[228px] rounded-[12px] border border-[#B83F59] bg-[#FFF5F2] p-3 text-[#452637] shadow-[0_14px_34px_rgba(69,38,55,0.24)]"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <LandmarkMapSymbol type={clickedLandmark.type} size={18} className="mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="font-editorial text-[13.5px] font-medium leading-snug text-[#452637]">
                    {clickedLandmark.label}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6E4458]">
                    {clickedLandmark.corridorCode}
                    {clickedLandmark.segmentNumber ? ` · Seg ${clickedLandmark.segmentNumber}` : ''}
                  </div>
                  {clickedLandmark.detail && (
                    <div className="mt-1 text-[11px] leading-snug text-[#9A687A]">
                      {clickedLandmark.detail}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClickedLandmark(null)}
                aria-label="Close landmark details"
                className="rounded p-0.5 text-[#9A687A] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Search / Filter Hover Preview Beacon */}
        {previewPt && previewLocation && (
          <div
            style={{ left: `${previewPt.xPct}%`, top: `${previewPt.yPct}%` }}
            className="pointer-events-none absolute z-25 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
          >
            <div className="mb-1.5 rounded-[8px] border border-[#B83F59] bg-[#FFF5F2] px-2.5 py-1 text-[11px] font-semibold text-[#452637] shadow-md whitespace-nowrap">
              {previewLocation.title}
            </div>
            <span className="h-3.5 w-3.5 rotate-45 rounded-[2px] border-[1.5px] border-[#452637] bg-[#F5D9A6] shadow" />
          </div>
        )}

        {/* Selected Search / Hotspot Focus Callout */}
        {focusPt && focusedFeature && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: `${focusPt.xPct}%`, top: `${focusPt.yPct}%` }}
            className="pointer-events-auto absolute z-28 -translate-x-1/2 -translate-y-full flex flex-col items-center"
          >
            <div className="max-w-[240px] rounded-[11px] border border-[#B83F59] bg-[#FFF5F2] px-3 py-2 text-[#452637] shadow-lg">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-editorial text-[13px] font-medium truncate">
                    {focusedFeature.title}
                  </div>
                  {focusedFeature.subtitle && (
                    <div className="mt-0.5 text-[10.5px] text-[#6E4458] truncate">
                      {focusedFeature.subtitle}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onClearFocus?.()}
                  aria-label="Clear focused location"
                  className="rounded p-0.5 text-[#9A687A] hover:bg-[#FFE5E5] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
            <div className="h-3 w-px bg-[#B83F59]" />
            <span className="h-2.5 w-2.5 -mt-1 rotate-45 rounded-[1.5px] border border-[#452637] bg-[#F5D9A6]" />
          </div>
        )}
      </div>

      {/* Bottom-Right Handcrafted Fallback Controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto absolute right-3 bottom-4 z-20 flex flex-col items-end gap-2"
      >
        <ExploreLayersMenu open={layersOpen} onClose={() => setLayersOpen(false)} />
        <div
          role="toolbar"
          aria-label="Explore 2D atlas controls"
          className="flex flex-col items-center gap-0.5 rounded-[13px] border border-[#E3A7AF] bg-[#FFF5F2] p-1 shadow-[0_12px_28px_rgba(69,38,55,0.18)]"
        >
          <button
            type="button"
            onClick={() => setZoomScale((s) => Math.min(2.2, Number((s + 0.25).toFixed(2))))}
            title="Zoom in"
            aria-label="Zoom in"
            className="st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] text-[#452637] hover:bg-[#FFE5E5] hover:text-[#B83F59] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoomScale((s) => Math.max(0.75, Number((s - 0.25).toFixed(2))))}
            title="Zoom out"
            aria-label="Zoom out"
            className="st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] text-[#452637] hover:bg-[#FFE5E5] hover:text-[#B83F59] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <div className="my-0.5 h-px w-5 bg-[#E3A7AF]/70" />
          <button
            type="button"
            onClick={() => setLayersOpen((o) => !o)}
            title="Map layers"
            aria-label="Map layers"
            aria-expanded={layersOpen}
            className={`st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] cursor-pointer ${
              layersOpen ? 'bg-[#B83F59] text-[#FFF7F7]' : 'text-[#452637] hover:bg-[#FFE5E5]'
            }`}
          >
            <AtlasLayersIcon active={layersOpen} />
          </button>
        </div>
      </div>

      {/* Subtle contextual 2D fallback notice */}
      <div className="pointer-events-none absolute right-3 top-3 z-20 rounded-[10px] border border-[#E3A7AF] bg-[#FFF5F2]/95 px-3 py-1.5 text-[11px] font-medium text-[#6E4458] shadow-xs">
        2D road atlas
      </div>
    </div>
  );
}
