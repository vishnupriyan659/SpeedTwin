import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Pause } from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import {
  CloseInstrumentButton,
  HangingDetailTab,
  LocateMapButton,
  SegmentNavArrows,
} from './AnalyticsControls.jsx';

export const SAFETY_COLORS = {
  PRIORITY_REVIEW: '#FF4D61',
  VERIFY_FIRST: '#FFB547',
  MONITOR: '#35E5AA',
  CANNOT_ASSESS: '#A3AAB8',
};

/**
 * Individually handcrafted miniature road-engineering icons for all 9 SpeedTwin Analytics sections.
 */
export function AnalyticsSectionIcon({ tabId, active = false, size = 18 }) {
  const stroke = active ? (tabId === 'nightsight' ? '#374578' : '#B83F59') : '#5B374A';
  const fillSoft = active
    ? tabId === 'nightsight'
      ? '#E4E9F8'
      : '#FCE9C5'
    : '#FFE5E5';
  const accent = tabId === 'nightsight' ? '#F5D9A6' : '#B83F59';

  switch (tabId) {
    case 'overview':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M3.5 16.5C5.2 12 7.2 10.6 9.8 10.2C12.4 9.8 14.3 8.2 16.2 4" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M5.2 14.5C6.8 12.2 8.2 11.2 10 10.8C11.8 10.4 13.4 9.2 14.8 6.4" stroke="#F5D9A6" strokeWidth="1" strokeDasharray="2 2" strokeLinecap="round" />
          <circle cx="15.8" cy="4.4" r="2.2" fill={fillSoft} stroke={stroke} strokeWidth="1.25" />
          <circle cx="4.1" cy="15.7" r="1.6" fill={accent} />
        </svg>
      );
    case 'speed':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M3.2 14.2A7.2 7.2 0 1 1 16.8 14.2" stroke={stroke} strokeWidth="1.55" strokeLinecap="round" fill={fillSoft} fillOpacity="0.45" />
          <path d="M5.6 12.8L4.6 13.3M6.2 8.5L5.3 7.9M10 6.8V5.7M13.8 8.5L14.7 7.9" stroke={stroke} strokeWidth="1.15" strokeLinecap="round" />
          <path d="M10 13.4L13.9 9.2" stroke={accent} strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="10" cy="13.4" r="1.7" fill="#F5D9A6" stroke={stroke} strokeWidth="1.15" />
          <line x1="4.5" y1="16.4" x2="15.5" y2="16.4" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
        </svg>
      );
    case 'risk':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M10 2.5L17.5 10L10 17.5L2.5 10L10 2.5Z" fill={fillSoft} stroke={stroke} strokeWidth="1.45" strokeLinejoin="round" />
          <path d="M10 6.6V10.6" stroke={accent} strokeWidth="1.75" strokeLinecap="round" />
          <circle cx="10" cy="13.2" r="1.05" fill={accent} />
        </svg>
      );
    case 'roadaudit':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M2.5 13.5H17.5" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M5.2 13.5L7.4 6.5H12.6L14.8 13.5" fill={fillSoft} stroke={stroke} strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M10 7.7V12.4" stroke={accent} strokeWidth="1.2" strokeDasharray="1.8 1.6" strokeLinecap="round" />
          <path d="M4.2 16.4H15.8M4.2 15.2V17.4M15.8 15.2V17.4" stroke={stroke} strokeWidth="1.1" strokeLinecap="round" opacity="0.7" />
        </svg>
      );
    case 'speedguard':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M3.5 16V6.2H16.5V16" stroke={stroke} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="6" y="4.2" width="8" height="3.6" rx="1.2" fill={fillSoft} stroke={stroke} strokeWidth="1.2" />
          <circle cx="8.3" cy="6" r="0.9" fill={accent} />
          <circle cx="11.7" cy="6" r="0.9" fill="#0E7A56" />
          <path d="M6.5 15.8L8.2 10.2H11.8L13.5 15.8" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" />
          <path d="M10 11.4V15.2" stroke="#F5D9A6" strokeWidth="1.2" strokeDasharray="1.6 1.5" strokeLinecap="round" />
        </svg>
      );
    case 'signaudit':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M3 6.2V3.8H5.4M14.6 3.8H17V6.2M17 13.8V16.2H14.6M5.4 16.2H3V13.8" stroke={stroke} strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" opacity="0.65" />
          <circle cx="10" cy="10" r="4.6" fill="#FFFDFB" stroke={accent} strokeWidth="1.7" />
          <path d="M8.3 11.3V8.7H11.5V11.3H8.3Z" stroke={stroke} strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
      );
    case 'nightsight':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M12.6 3.4A5.4 5.4 0 1 0 16.6 11.2A4.3 4.3 0 1 1 12.6 3.4Z" fill={fillSoft} stroke={stroke} strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M3.2 15.8L8.5 13.2L10.6 15.8H3.2Z" fill="#F5D9A6" fillOpacity="0.85" />
          <path d="M3 16.2H16.8" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'crashes':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M5 3.4H12.2L15.4 6.6V16.6H5V3.4Z" fill={fillSoft} stroke={stroke} strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M12 3.4V6.8H15.4" stroke={stroke} strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M7.5 10.2H12.8M7.5 13H11.2" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'validation':
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
          <line x1="3.5" y1="15.8" x2="16.5" y2="15.8" stroke={stroke} strokeWidth="1.35" strokeLinecap="round" />
          <line x1="6.5" y1="6.4" x2="6.5" y2="13.4" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
          <line x1="5" y1="6.4" x2="8" y2="6.4" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
          <line x1="5" y1="13.4" x2="8" y2="13.4" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="6.5" cy="9.9" r="1.7" fill="#F5D9A6" stroke={stroke} strokeWidth="1.1" />
          <line x1="13.5" y1="4.4" x2="13.5" y2="11.6" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
          <line x1="12" y1="4.4" x2="15" y2="4.4" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
          <line x1="12" y1="11.6" x2="15" y2="11.6" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="13.5" cy="8" r="1.7" fill={fillSoft} stroke={accent} strokeWidth="1.15" />
        </svg>
      );
  }
}

/**
 * Handcrafted Indian-Highway Signboard Corridor Selector (NH arch crest vs SH gantry plate).
 */
export function CorridorSignboardSwitcher({ corridors, activeCorridorId, onSelect }) {
  return (
    <div role="radiogroup" aria-label="Select highway corridor" className="inline-flex items-center gap-2">
      {corridors.map((c) => {
        const isNH = String(c.code || '').startsWith('NH');
        const active = c.id === activeCorridorId;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onSelect(c.id)}
            className={`group st-focus-ring relative overflow-hidden flex items-center gap-2 rounded-[10px] border px-3 py-1.5 cursor-pointer transition-all ${
              active
                ? isNH
                  ? 'border-[#B83F59] bg-[#FFFDFB] shadow-[0_6px_16px_rgba(184,63,89,0.14),0_0_0_2px_rgba(245,217,166,0.5)]'
                  : 'border-[#452637] bg-[#FFFDFB] shadow-[0_6px_16px_rgba(69,38,55,0.14),0_0_0_2px_rgba(245,217,166,0.5)]'
                : 'border-[#E3A7AF]/90 bg-[#FFF5F2] hover:border-[#B83F59]/70 hover:bg-[#FFFDFB]'
            }`}
          >
            <svg width="15" height="16" viewBox="0 0 16 17" fill="none" aria-hidden="true" className="shrink-0">
              {isNH ? (
                <>
                  <path d="M2 5.4C2 3.1 4.6 1.6 8 1.6C11.4 1.6 14 3.1 14 5.4V10.6C14 13.1 11.4 14.9 8 15.6C4.6 14.9 2 13.1 2 10.6V5.4Z" fill="#FFFDFB" stroke={active ? '#B83F59' : '#452637'} strokeWidth="1.35" />
                  <path d="M2.6 5.4C2.6 3.6 4.9 2.2 8 2.2C11.1 2.2 13.4 3.6 13.4 5.4V6.6H2.6V5.4Z" fill={active ? '#F5D9A6' : '#FFE5E5'} />
                  <line x1="2.7" y1="6.7" x2="13.3" y2="6.7" stroke="#452637" strokeWidth="0.9" />
                  <path d="M5.4 10.2H10.6M6.5 12.4H9.5" stroke="#B83F59" strokeWidth="1.2" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <rect x="1.8" y="2.2" width="12.4" height="12.6" rx="2.3" fill="#FFFDFB" stroke="#452637" strokeWidth="1.35" />
                  <rect x="2.4" y="2.8" width="11.2" height="3.8" rx="1.2" fill="#452637" />
                  <circle cx="8" cy="4.7" r="1" fill={active ? '#35E5AA' : '#F5D9A6'} />
                  <path d="M5.2 10.2H10.8M6.4 12.2H9.6" stroke="#0E7A56" strokeWidth="1.2" strokeLinecap="round" />
                </>
              )}
            </svg>
            <div className="flex flex-col text-left leading-none">
              <span className={`font-sign text-[14px] font-bold tracking-[0.05em] ${active ? 'text-[#452637]' : 'text-[#6E4458]'}`}>
                {c.code}
              </span>
              <span className="mt-0.5 font-mono text-[10px] text-[#8F6074] tabular-nums">
                {c.lengthKm} km
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function FitFrameIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M2.2 5.2V2.6H4.8M11.2 2.6H13.8V5.2M13.8 10.8V13.4H11.2M4.8 13.4H2.2V10.8" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 10.5C6.4 8.2 9.6 7.8 11 5.5" stroke="#B83F59" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="5" cy="10.5" r="1.15" fill="#F5D9A6" stroke="currentColor" strokeWidth="0.9" />
      <circle cx="11" cy="5.5" r="1.15" fill="#B83F59" />
    </svg>
  );
}

/**
 * Handcrafted Indian IRC:67 Road Sign SVG (speed limit, curve warning, school/village, unverified)
 */
export function RoadSignMiniSvg({ kind = 'speed', value = null, size = 34 }) {
  if (kind === 'unverified') {
    return (
      <svg width={size} height={size} viewBox="0 0 38 38" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="19" cy="19" r="14.5" fill="#FFF9F6" stroke="#C79AA5" strokeWidth="1.8" strokeDasharray="3.4 2.6" />
        <circle cx="19" cy="19" r="11" fill="none" stroke="#F5D9A6" strokeWidth="0.9" />
        <text x="19" y="23.5" textAnchor="middle" fill="#8F6074" fontSize="13" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
          ?
        </text>
      </svg>
    );
  }
  if (kind === 'warning') {
    return (
      <svg width={size} height={size} viewBox="0 0 38 38" fill="none" aria-hidden="true" className="shrink-0">
        <path d="M19 4L34 31.2H4L19 4Z" fill="#FFFDFB" stroke="#D12E47" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M16.5 26.2V21.5C16.5 19.4 18 18 20.6 17.2L22 16.6" stroke="#452637" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M20.2 14.4L23.2 16.4L21.2 19.2" stroke="#452637" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'school') {
    return (
      <svg width={size} height={size} viewBox="0 0 38 38" fill="none" aria-hidden="true" className="shrink-0">
        <path d="M19 4L34 31.2H4L19 4Z" fill="#FFFBEB" stroke="#D12E47" strokeWidth="2.6" strokeLinejoin="round" />
        <circle cx="16.5" cy="17.5" r="2.1" fill="#452637" />
        <path d="M14.5 27L16.4 21.2L19.4 24.4L21.5 27" stroke="#452637" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="22.4" cy="19.5" r="1.6" fill="#452637" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 38 38" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="19" cy="19" r="15.2" fill="#FFFDFB" stroke="#D12E47" strokeWidth="3" />
      <circle cx="19" cy="19" r="12.3" fill="none" stroke="#F5D9A6" strokeWidth="0.9" />
      <text
        x="19"
        y="23.8"
        textAnchor="middle"
        fill="#452637"
        fontSize={String(value || '--').length > 2 ? '10.5' : '13.5'}
        fontWeight="700"
        fontFamily="Barlow Condensed, DM Sans, sans-serif"
      >
        {value ?? '--'}
      </text>
    </svg>
  );
}

/**
 * Miniature Architectural Landmark Icon for the Engineered Highway Ribbon
 */
function LandmarkMiniIcon({ type }) {
  if (type === 'school') {
    return (
      <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path d="M1.8 6.5L7 2.2L12.2 6.5V12.2H1.8V6.5Z" fill="#FEF3C7" stroke="#B45309" strokeWidth="1.2" strokeLinejoin="round" />
        <rect x="5.6" y="8" width="2.8" height="4.2" fill="#B45309" />
        <circle cx="7" cy="5.5" r="0.9" fill="#B83F59" />
      </svg>
    );
  }
  if (type === 'hospital') {
    return (
      <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <rect x="1.8" y="1.8" width="10.4" height="10.4" rx="2.2" fill="#FFE4E6" stroke="#D12E47" strokeWidth="1.2" />
        <path d="M7 4V10M4 7H10" stroke="#D12E47" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === 'junction') {
    return (
      <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <circle cx="7" cy="7" r="5" fill="#ECFDF5" stroke="#0E7A56" strokeWidth="1.2" />
        <path d="M7 3.6V10.4M7 7L10.4 7" stroke="#0E7A56" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <rect x="2.2" y="3.2" width="9.6" height="6.8" rx="1.8" fill="#FFE8E5" stroke="#B83F59" strokeWidth="1.2" />
      <line x1="2.6" y1="6.4" x2="11.4" y2="6.4" stroke="#B83F59" strokeWidth="1" />
      <circle cx="4.5" cy="11.2" r="1.1" fill="#452637" />
      <circle cx="9.5" cy="11.2" r="1.1" fill="#452637" />
    </svg>
  );
}

/**
 * ENGINEERED CORRIDOR HIGHWAY RIBBON (Primary Home: Safety Overview)
 * Unboxed museum-grade miniature roadway: shoulder curbs, reflective champagne road studs,
 * dashed centreline markings, accurate segment safety bands, miniature milestone posts,
 * collision-safe architectural landmarks, and directional Prev/Next segment controls.
 */
export function CorridorHighwayRibbon({
  analytics,
  filteredIds = null,
  hoveredSegmentId = null,
  selectedSegmentId = null,
  onHoverSegment,
  onSelectSegment,
  onLocateSegment,
}) {
  const segments = analytics?.segments || [];
  const landmarks = analytics?.landmarks || [];
  const totalKm = Math.max(0.5, analytics?.corridor?.lengthKm || 10);
  const isNH = String(analytics?.corridor?.code || '').startsWith('NH');

  const filteredSet = useMemo(() => (filteredIds ? new Set(filteredIds) : null), [filteredIds]);

  const activeSeg = useMemo(() => {
    const id = hoveredSegmentId || selectedSegmentId;
    return id ? segments.find((s) => s.id === id) || null : segments[0] || null;
  }, [segments, hoveredSegmentId, selectedSegmentId]);

  const activeIdx = useMemo(() => {
    if (!activeSeg) return -1;
    return segments.findIndex((s) => s.id === activeSeg.id);
  }, [segments, activeSeg]);

  const kmTicks = useMemo(() => {
    const step = totalKm > 25 ? 5 : totalKm > 12 ? 2 : 1;
    const ticks = [];
    for (let k = 0; k <= totalKm; k += step) {
      ticks.push(Number(k.toFixed(1)));
    }
    const last = ticks[ticks.length - 1] ?? 0;
    const gapRatio = (totalKm - last) / totalKm;
    if (gapRatio >= 0.1) {
      ticks.push(Number(totalKm.toFixed(1)));
    } else if (ticks.length > 1 && totalKm - last > 0.05) {
      ticks[ticks.length - 1] = Number(totalKm.toFixed(1));
    }
    return ticks;
  }, [totalKm]);

  // Collision-safe landmark placement (min 14% horizontal separation)
  const plottedLandmarks = useMemo(() => {
    const segByNum = new Map(segments.map((s) => [s.segmentNumber, s]));
    const placed = [];
    landmarks.forEach((lm) => {
      const seg = segByNum.get(lm.segmentNumber);
      if (!seg) return;
      const pct = Math.max(6, Math.min(94, (seg.midKm / totalKm) * 100));
      if (placed.some((p) => Math.abs(p.pct - pct) < 14)) return;
      placed.push({ ...lm, pct, segmentId: seg.id, midKm: seg.midKm });
    });
    return placed.slice(0, 6);
  }, [landmarks, segments, totalKm]);

  const studPositions = [6, 14, 22, 30, 38, 46, 54, 62, 70, 78, 86, 94];

  return (
    <div className="space-y-3">
      {/* Synchronised Live Readout + Prev/Next + Locate */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-live="polite" className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[14px] tabular-nums">
          {activeSeg && (
            <>
              <span className="font-mono text-[15px] font-bold text-[#452637]">
                Seg {activeSeg.segmentNumber}
              </span>
              <span className="font-mono text-[12.5px] text-[#8F6074]">
                {activeSeg.startKm.toFixed(2)}–{activeSeg.endKm.toFixed(2)} km
              </span>
              <span className="text-[#452637]">{activeSeg.roadContext}</span>
              <span
                className="text-[13px] font-semibold"
                style={{ color: DECISION_META[activeSeg.decision]?.color || '#6E4458' }}
              >
                · {DECISION_META[activeSeg.decision]?.label}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <SegmentNavArrows
            disablePrev={activeIdx <= 0}
            disableNext={activeIdx < 0 || activeIdx >= segments.length - 1}
            onPrev={() => {
              if (activeIdx > 0) onSelectSegment?.(segments[activeIdx - 1].id);
            }}
            onNext={() => {
              if (activeIdx >= 0 && activeIdx < segments.length - 1) {
                onSelectSegment?.(segments[activeIdx + 1].id);
              }
            }}
          />
          {activeSeg && onLocateSegment && (
            <LocateMapButton
              compact
              label="Locate on Map"
              onClick={() => onLocateSegment(activeSeg)}
            />
          )}
        </div>
      </div>

      {/* Drafting Stage: Landmarks + Engineered Miniature Roadway + Kilometre Milestones */}
      <div className="rounded-[16px] bg-[#FFFDFB] px-5 pt-5 pb-4 ring-1 ring-[#E3A7AF]/55">
        {/* Collision-safe Architectural Landmarks Track */}
        {plottedLandmarks.length > 0 && (
          <div className="relative h-12 w-full select-none">
            {plottedLandmarks.map((lm) => (
              <button
                key={lm.id}
                type="button"
                onMouseEnter={() => onHoverSegment?.(lm.segmentId)}
                onMouseLeave={() => onHoverSegment?.(null)}
                onClick={() => onSelectSegment?.(lm.segmentId)}
                style={{ left: `${lm.pct}%` }}
                title={`${lm.label} (Km ${lm.midKm.toFixed(1)})`}
                className="group absolute bottom-0 -translate-x-1/2 flex flex-col items-center cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#5B374A] group-hover:text-[#B83F59] transition-colors max-w-[126px]">
                  <LandmarkMiniIcon type={lm.type} />
                  <span className="truncate">{lm.label}</span>
                </span>
                <span className="mt-1 h-3 w-[1.5px] bg-[#D6A4AE] group-hover:bg-[#B83F59] transition-colors" />
              </button>
            ))}
          </div>
        )}

        {/* Engineered Roadway Deck: Outer Shoulders + Cat's-Eye Studs + Segment Carriageway */}
        <div className="relative rounded-[12px] bg-[#452637] px-1.5 py-2 shadow-[inset_0_2px_6px_rgba(25,10,18,0.35)]">
          {/* Upper & Lower Champagne Reflective Road Studs */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-3 top-[3px] flex justify-between">
            {studPositions.map((p) => (
              <span key={`t-${p}`} className="h-[2.5px] w-2.5 rounded-full bg-[#F5D9A6]/80" />
            ))}
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-3 bottom-[3px] flex justify-between">
            {studPositions.map((p) => (
              <span key={`b-${p}`} className="h-[2.5px] w-2.5 rounded-full bg-[#F5D9A6]/70" />
            ))}
          </div>

          {/* Segmented Carriageway Pavement */}
          <div className="relative flex h-12 w-full items-stretch gap-[1.5px] overflow-hidden rounded-[6px] bg-[#361C2B]">
            {/* Crisp White Edge Lines + Dashed Champagne Centreline */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[3px] z-10 h-[1px] bg-[#FFFDFB]/60" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-[3px] z-10 h-[1px] bg-[#FFFDFB]/60" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-1/2 z-10 h-[1.5px] -translate-y-1/2 border-t-[1.5px] border-dashed border-[#FFFDFB]/90"
            />

            {segments.map((seg) => {
              const isIncluded = !filteredSet || filteredSet.has(seg.id);
              const isSelected = selectedSegmentId === seg.id;
              const isHovered = hoveredSegmentId === seg.id;
              const isActive = isSelected || isHovered;
              const segWidthPct = Math.max(0.8, ((seg.endKm - seg.startKm) / totalKm) * 100);
              const color = DECISION_META[seg.decision]?.color || '#A3AAB8';
              return (
                <button
                  key={seg.id}
                  type="button"
                  aria-label={`Segment ${seg.segmentNumber}, ${seg.startKm.toFixed(1)} to ${seg.endKm.toFixed(1)} km, ${DECISION_META[seg.decision]?.label}`}
                  onMouseEnter={() => onHoverSegment?.(seg.id)}
                  onMouseLeave={() => onHoverSegment?.(null)}
                  onClick={() => onSelectSegment?.(seg.id)}
                  style={{
                    width: `${segWidthPct}%`,
                    backgroundColor: color,
                    opacity: isIncluded ? (isActive ? 1 : 0.9) : 0.16,
                  }}
                  className={`relative h-full cursor-pointer transition-all duration-150 ${
                    isActive
                      ? 'z-20 scale-y-[1.12] ring-2 ring-[#FFFDFB] shadow-md'
                      : 'hover:opacity-100'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Illustrated Kilometre Milestone Posts Along Chainage Scale */}
        <div className="relative mt-3 h-8 w-full select-none">
          <div aria-hidden="true" className="absolute inset-x-0 top-1 h-[1px] bg-[#E3A7AF]/60" />
          {kmTicks.map((km, idx) => {
            const pct = (km / totalKm) * 100;
            const alignClass =
              idx === 0
                ? 'translate-x-0 items-start'
                : idx === kmTicks.length - 1
                  ? '-translate-x-full items-end'
                  : '-translate-x-1/2 items-center';
            return (
              <div
                key={km}
                style={{ left: `${pct}%` }}
                className={`absolute top-0 flex flex-col ${alignClass}`}
              >
                <svg width="11" height="13" viewBox="0 0 12 14" fill="none" aria-hidden="true">
                  <path
                    d="M2 5.2C2 2.8 3.8 1.5 6 1.5C8.2 1.5 10 2.8 10 5.2V12.5H2V5.2Z"
                    fill="#FFFDFB"
                    stroke="#6E4458"
                    strokeWidth="1.1"
                  />
                  <path
                    d="M2.5 5.2C2.5 3.4 4.1 2.1 6 2.1C7.9 2.1 9.5 3.4 9.5 5.2V5.8H2.5V5.2Z"
                    fill={isNH ? '#F5D9A6' : '#35E5AA'}
                  />
                </svg>
                <span className="mt-0.5 font-mono text-[11px] font-medium text-[#6E4458] tabular-nums whitespace-nowrap">
                  {km.toFixed(1)} km
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * INTERACTIVE ENGINEERING CROSS-SECTION DRAWING BOARD (Primary Home: RoadAudit)
 * Full-width technical drawing with individually inspectable roadway zones,
 * precise architectural dimension arrows, survey witness marks, and synchronized readout.
 */
export function RoadCrossSectionDiagram({
  curvatureDeg = 0,
  terrainProxyGradientPct = null,
  roadContext = 'Rural Highway',
  widthMeasured = false,
  junctionDensity = 0,
}) {
  const [activeZone, setActiveZone] = useState('carriageway');

  const zones = {
    shoulderLeft: {
      title: 'Left Shoulder & Recovery Margin',
      status: widthMeasured ? 'Field measured' : 'Unmeasured — physical tape survey required',
      detail: 'OpenStreetMap omits usable shoulder width and drop-off condition. Verify unpaved shoulder stability and drainage edge.',
    },
    carriageway: {
      title: 'Carriageway & Lane Geometry',
      status: widthMeasured ? 'Field measured' : 'Width unrecorded in OSM',
      detail: `${roadContext} alignment with ${curvatureDeg}° horizontal curvature and ${junctionDensity} mapped junction point(s). Confirm effective paved width across bends and culverts.`,
    },
    centreline: {
      title: 'Centreline, Alignment & Camber',
      status: `OSM Curvature ${curvatureDeg}° · Superelevation unrecorded`,
      detail: 'Horizontal bend severity is derived from corridor coordinates; cross-fall camber and overtaking sightline markings require field verification.',
    },
    vergeRight: {
      title: 'Right Verge & Clear-Zone Envelope',
      status: 'Obstacles & clear-zone unmeasured',
      detail: 'Inspect for unforgiving roadside hazards (utility poles, culvert headwalls, trees, compound walls) within recovery distance.',
    },
    terrain: {
      title: 'Subgrade & Longitudinal Terrain Proxy',
      status:
        terrainProxyGradientPct != null && terrainProxyGradientPct !== ''
          ? `DEM Proxy ~${terrainProxyGradientPct}% (coarse estimate)`
          : 'Pending DEM elevation query',
      detail: 'Longitudinal grade is an indicative digital elevation model proxy and never replaces physical clinometer or total-station survey.',
    },
  };

  const currentInfo = zones[activeZone] || zones.carriageway;

  return (
    <div className="space-y-4">
      <div className="rounded-[16px] bg-[#FFFDFB] p-4 sm:p-5 ring-1 ring-[#E3A7AF]/60">
        <svg
          viewBox="0 0 680 212"
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`Interactive engineering cross-section drawing for ${roadContext}. Horizontal curvature ${curvatureDeg} degrees. Select any roadway element to inspect its survey status.`}
        >
          <defs>
            <pattern id="st-drafting-grid-lg" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#E3A7AF" strokeOpacity="0.22" strokeWidth="0.7" />
            </pattern>
            <marker id="st-dim-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 1 2 L 9 5 L 1 8 Z" fill="#B83F59" />
            </marker>
            <marker id="st-dim-arrow-amber" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 1 2 L 9 5 L 1 8 Z" fill="#B45309" />
            </marker>
          </defs>

          {/* Engineering Blueprint Paper Surface */}
          <rect x="0" y="0" width="680" height="212" rx="10" fill="#FFFDFB" />
          <rect x="0" y="0" width="680" height="212" rx="10" fill="url(#st-drafting-grid-lg)" />

          {/* Corner Survey Registration Marks */}
          <path d="M12 22V12H22M658 12H668V22M668 190V200H658M22 200H12V190" stroke="#D49AA4" strokeWidth="1" />

          {/* Subgrade & Embankment Slope (Clickable: terrain) */}
          <g
            role="button"
            tabIndex={0}
            onClick={() => setActiveZone('terrain')}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setActiveZone('terrain')}
            className="cursor-pointer outline-none"
          >
            <path
              d="M 22 178 L 86 144 L 594 144 L 658 178 L 658 196 L 22 196 Z"
              fill={activeZone === 'terrain' ? '#EFE0DC' : '#F6ECE9'}
              stroke={activeZone === 'terrain' ? '#B83F59' : '#D5A6AE'}
              strokeWidth={activeZone === 'terrain' ? '1.6' : '1'}
            />
            <text x="340" y="176" textAnchor="middle" fill="#6E4458" fontSize="10.5" fontFamily="IBM Plex Mono, monospace">
              Subgrade · DEM Proxy Grade:{' '}
              {terrainProxyGradientPct != null && terrainProxyGradientPct !== ''
                ? `~${terrainProxyGradientPct}% (unverified)`
                : 'Pending DEM'}
            </text>
          </g>

          {/* Left Shoulder (Clickable: shoulderLeft) */}
          <g
            role="button"
            tabIndex={0}
            onClick={() => setActiveZone('shoulderLeft')}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setActiveZone('shoulderLeft')}
            className="cursor-pointer outline-none"
          >
            <rect
              x="88"
              y="130"
              width="92"
              height="15"
              rx="2"
              fill="#F5D9A6"
              fillOpacity={activeZone === 'shoulderLeft' ? '0.95' : '0.62'}
              stroke={activeZone === 'shoulderLeft' ? '#92400E' : '#B45309'}
              strokeDasharray={activeZone === 'shoulderLeft' ? undefined : '4 2.5'}
              strokeWidth={activeZone === 'shoulderLeft' ? '1.8' : '1.1'}
            />
            {/* Architectural Dimension Arrow */}
            <line x1="90" y1="88" x2="178" y2="88" stroke="#B45309" strokeWidth="1.1" markerStart="url(#st-dim-arrow-amber)" markerEnd="url(#st-dim-arrow-amber)" />
            <line x1="88" y1="80" x2="88" y2="124" stroke="#B45309" strokeWidth="0.8" strokeDasharray="2 2" opacity="0.65" />
            <line x1="180" y1="80" x2="180" y2="124" stroke="#B45309" strokeWidth="0.8" strokeDasharray="2 2" opacity="0.65" />
            <text x="134" y="76" textAnchor="middle" fill="#92400E" fontSize="11" fontWeight="600" fontFamily="DM Sans, sans-serif">
              Left Shoulder
            </text>
            <text x="134" y="104" textAnchor="middle" fill="#8F6074" fontSize="10" fontFamily="IBM Plex Mono, monospace">
              Unmeasured
            </text>
          </g>

          {/* Main Carriageway (Clickable: carriageway) */}
          <g
            role="button"
            tabIndex={0}
            onClick={() => setActiveZone('carriageway')}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setActiveZone('carriageway')}
            className="cursor-pointer outline-none"
          >
            <rect
              x="180"
              y="124"
              width="320"
              height="21"
              rx="3"
              fill={activeZone === 'carriageway' ? '#452637' : '#5D4150'}
              stroke={activeZone === 'carriageway' ? '#B83F59' : '#452637'}
              strokeWidth={activeZone === 'carriageway' ? '2' : '1.2'}
            />
            {/* Edge markings */}
            <line x1="190" y1="127" x2="190" y2="142" stroke="#FFFDFB" strokeWidth="1.8" />
            <line x1="490" y1="127" x2="490" y2="142" stroke="#FFFDFB" strokeWidth="1.8" />
            {/* Lane travel direction chevrons */}
            <text x="260" y="138" textAnchor="middle" fill="#F5D9A6" fillOpacity="0.7" fontSize="10" fontFamily="IBM Plex Mono, monospace">
              LANE 1
            </text>
            <text x="420" y="138" textAnchor="middle" fill="#F5D9A6" fillOpacity="0.7" fontSize="10" fontFamily="IBM Plex Mono, monospace">
              LANE 2
            </text>

            {/* Primary Carriageway Dimension Line */}
            <line x1="184" y1="42" x2="496" y2="42" stroke="#B83F59" strokeWidth="1.25" markerStart="url(#st-dim-arrow)" markerEnd="url(#st-dim-arrow)" />
            <line x1="180" y1="32" x2="180" y2="118" stroke="#B83F59" strokeWidth="0.85" strokeDasharray="2 3" opacity="0.6" />
            <line x1="500" y1="32" x2="500" y2="118" stroke="#B83F59" strokeWidth="0.85" strokeDasharray="2 3" opacity="0.6" />
            <rect x="242" y="29" width="196" height="24" rx="5" fill="#FFFDFB" stroke={activeZone === 'carriageway' ? '#B83F59' : '#E3A7AF'} strokeWidth="1" />
            <text x="340" y="45" textAnchor="middle" fill="#452637" fontSize="11.5" fontWeight="600" fontFamily="DM Sans, sans-serif">
              {widthMeasured ? 'Carriageway: Field Logged' : 'Carriageway · Tape Survey Req.'}
            </text>
          </g>

          {/* Centreline Crown & Alignment Axis (Clickable: centreline) */}
          <g
            role="button"
            tabIndex={0}
            onClick={() => setActiveZone('centreline')}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setActiveZone('centreline')}
            className="cursor-pointer outline-none"
          >
            <line x1="340" y1="68" x2="340" y2="152" stroke="#B83F59" strokeWidth={activeZone === 'centreline' ? '2' : '1.2'} strokeDasharray="5 3" />
            <circle cx="340" cy="124" r="5" fill="#F5D9A6" stroke="#B83F59" strokeWidth="1.6" />
            <text x="340" y="84" textAnchor="middle" fill="#B83F59" fontSize="10.5" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
              CL · {curvatureDeg}° curve
            </text>
          </g>

          {/* Right Shoulder & Verge / Clear Zone (Clickable: vergeRight) */}
          <g
            role="button"
            tabIndex={0}
            onClick={() => setActiveZone('vergeRight')}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setActiveZone('vergeRight')}
            className="cursor-pointer outline-none"
          >
            <rect
              x="500"
              y="130"
              width="92"
              height="15"
              rx="2"
              fill="#F5D9A6"
              fillOpacity={activeZone === 'vergeRight' ? '0.95' : '0.62'}
              stroke={activeZone === 'vergeRight' ? '#92400E' : '#B45309'}
              strokeDasharray={activeZone === 'vergeRight' ? undefined : '4 2.5'}
              strokeWidth={activeZone === 'vergeRight' ? '1.8' : '1.1'}
            />
            <line x1="502" y1="88" x2="590" y2="88" stroke="#B45309" strokeWidth="1.1" markerStart="url(#st-dim-arrow-amber)" markerEnd="url(#st-dim-arrow-amber)" />
            <line x1="592" y1="80" x2="592" y2="124" stroke="#B45309" strokeWidth="0.8" strokeDasharray="2 2" opacity="0.65" />
            <text x="546" y="76" textAnchor="middle" fill="#92400E" fontSize="11" fontWeight="600" fontFamily="DM Sans, sans-serif">
              Verge / Clear Zone
            </text>
            <text x="546" y="104" textAnchor="middle" fill="#8F6074" fontSize="10" fontFamily="IBM Plex Mono, monospace">
              Unmeasured
            </text>
          </g>

          {/* Architectural Roadside Context: Kilometre Post (left) + Tree / Pole (right) */}
          <g opacity="0.9">
            <path d="M52 122C52 117 56 114 61 114C66 114 70 117 70 122V144H52V122Z" fill="#FFFDFB" stroke="#452637" strokeWidth="1.2" />
            <path d="M53 122C53 118 56.5 115 61 115C65.5 115 69 118 69 122V124H53V122Z" fill="#F5D9A6" />
            <circle cx="622" cy="108" r="15" fill="#DCECD7" stroke="#6E9A74" strokeWidth="1.2" />
            <line x1="622" y1="123" x2="622" y2="152" stroke="#6E4458" strokeWidth="2.4" />
          </g>
        </svg>
      </div>

      {/* Synchronised Element Readout Bar (Unboxed, Hairline Anchored) */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-t border-[#E3A7AF]/55 pt-3.5">
        <div className="space-y-0.5 max-w-2xl">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className="font-editorial text-[17px] font-semibold text-[#452637]">
              {currentInfo.title}
            </span>
            <span className="font-mono text-[12px] font-semibold text-[#B83F59]">
              · {currentInfo.status}
            </span>
          </div>
          <p className="text-[13.5px] leading-relaxed text-[#6E4458]">{currentInfo.detail}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'shoulderLeft', label: 'Shoulder' },
            { id: 'carriageway', label: 'Carriageway' },
            { id: 'centreline', label: 'Alignment' },
            { id: 'vergeRight', label: 'Clear Zone' },
            { id: 'terrain', label: 'Grade' },
          ].map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setActiveZone(z.id)}
              className={`st-focus-ring rounded-[7px] px-2.5 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                activeZone === z.id
                  ? 'bg-[#B83F59] text-[#FFFDFB]'
                  : 'text-[#6E4458] hover:bg-[#FFF0EC] hover:text-[#452637]'
              }`}
            >
              {z.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * REFINED NIGHTSIGHT ROAD & VEHICLE VISIBILITY INSTRUMENT (Primary Home: NightSight)
 * Realistic miniature coupe proportions, dual champagne headlight cones, reflective studs,
 * calibrated 0m–150m+ distance scale, smooth Day / Twilight / Night lighting transitions,
 * and Required vs Field-Measured Stopping Sight Distance boundaries.
 */
export function NightSightVisibilityDiagram({
  timeOfDay = 'night',
  requiredSsdM = 90,
  measuredSsdM = null,
  referenceSpeedKmh = 60,
}) {
  const maxScaleM = Math.max(160, Math.ceil(Math.max(requiredSsdM, measuredSsdM || 0) / 50) * 50 + 25);
  const trackStart = 122;
  const trackSpan = 516;
  const xForMeters = (m) =>
    Math.round(trackStart + (Math.min(maxScaleM, Math.max(0, m)) / maxScaleM) * trackSpan);

  const xReq = xForMeters(requiredSsdM);
  const xMeas = measuredSsdM !== null ? xForMeters(measuredSsdM) : null;
  const distanceTicks = [0, 50, 100, 150, 200].filter((d) => d <= maxScaleM);

  const skyTop =
    timeOfDay === 'day' ? '#EBF3FA' : timeOfDay === 'twilight' ? '#DFE3F5' : '#1E2747';
  const skyHorizon =
    timeOfDay === 'day' ? '#DAE8F4' : timeOfDay === 'twilight' ? '#F3DDD4' : '#2C3861';
  const roadTop =
    timeOfDay === 'day' ? '#6D5865' : timeOfDay === 'twilight' ? '#49425E' : '#171E35';
  const textOnSky = timeOfDay === 'night' ? '#F6F7FC' : '#2E385D';
  const subOnSky = timeOfDay === 'night' ? '#C4CCE8' : '#586389';
  const hasDeficit = measuredSsdM !== null && measuredSsdM < requiredSsdM;

  return (
    <div className="overflow-hidden rounded-[16px] ring-1 ring-[#C6CCE3] bg-[#FFFDFB]">
      <svg
        viewBox="0 0 680 224"
        className="w-full h-auto block"
        role="img"
        aria-label={`Stopping sight distance demonstration in ${timeOfDay} lighting. Required stopping sight distance is ${requiredSsdM} metres at ${referenceSpeedKmh} km/h.`}
      >
        <defs>
          <linearGradient id="st-ns-sky-v3" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={skyTop} />
            <stop offset="100%" stopColor={skyHorizon} />
          </linearGradient>
          <linearGradient id="st-ns-beam-outer" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#F5D9A6" stopOpacity={timeOfDay === 'day' ? '0.2' : timeOfDay === 'twilight' ? '0.48' : '0.78'} />
            <stop offset="62%" stopColor="#F5D9A6" stopOpacity={timeOfDay === 'day' ? '0.07' : timeOfDay === 'twilight' ? '0.18' : '0.26'} />
            <stop offset="100%" stopColor="#F5D9A6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="st-ns-beam-core" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FFF7E2" stopOpacity={timeOfDay === 'day' ? '0.24' : timeOfDay === 'twilight' ? '0.58' : '0.9'} />
            <stop offset="100%" stopColor="#F5D9A6" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Sky & Horizon */}
        <rect x="0" y="0" width="680" height="120" fill="url(#st-ns-sky-v3)" className="transition-all duration-300" />

        {/* Subtle distant tree/ridge horizon line */}
        <path
          d="M0 120 Q85 108 170 116 T340 114 T510 110 T680 117 V120 H0 Z"
          fill={timeOfDay === 'night' ? '#1A223B' : timeOfDay === 'twilight' ? '#8C819D' : '#B9C8D9'}
          fillOpacity={timeOfDay === 'day' ? '0.32' : '0.45'}
        />

        {/* Celestial Indicator */}
        {timeOfDay === 'day' && (
          <g>
            <circle cx="622" cy="34" r="14" fill="#F5D9A6" stroke="#D9A958" strokeWidth="1.5" />
            <circle cx="622" cy="34" r="20" fill="#F5D9A6" fillOpacity="0.22" />
          </g>
        )}
        {timeOfDay === 'twilight' && (
          <g>
            <path d="M592 104A26 26 0 0 1 644 104Z" fill="#F5D9A6" fillOpacity="0.92" />
            <line x1="0" y1="104" x2="680" y2="104" stroke="#F5D9A6" strokeOpacity="0.55" strokeWidth="1" />
          </g>
        )}
        {timeOfDay === 'night' && (
          <g>
            <path d="M620 20A12 12 0 1 0 631 38A9.4 9.4 0 1 1 620 20Z" fill="#F5D9A6" />
            <circle cx="548" cy="24" r="1.2" fill="#F5D9A6" opacity="0.72" />
            <circle cx="578" cy="40" r="1" fill="#F5D9A6" opacity="0.55" />
            <circle cx="516" cy="34" r="1.1" fill="#F5D9A6" opacity="0.48" />
            <circle cx="482" cy="22" r="0.9" fill="#F5D9A6" opacity="0.45" />
          </g>
        )}

        {/* Calibration Title Inside Sky */}
        <text x="22" y="27" fill={textOnSky} fontSize="13" fontWeight="600" fontFamily="DM Sans, sans-serif">
          Stopping Sight Distance Envelope · {timeOfDay.charAt(0).toUpperCase() + timeOfDay.slice(1)} ({referenceSpeedKmh} km/h)
        </text>
        <text x="22" y="44" fill={subOnSky} fontSize="10.8" fontFamily="DM Sans, sans-serif">
          IRC:73 required stopping boundary compared against field-measured line of sight
        </text>

        {/* Highway Pavement Deck */}
        <rect x="0" y="120" width="680" height="50" fill={roadTop} className="transition-all duration-300" />
        <line x1="0" y1="120" x2="680" y2="120" stroke="#C6CCE3" strokeOpacity="0.6" strokeWidth="1.2" />
        <line x1="0" y1="145" x2="680" y2="145" stroke="#F5D9A6" strokeOpacity="0.65" strokeWidth="1.8" strokeDasharray="14 11" />
        <line x1="0" y1="170" x2="680" y2="170" stroke="#C6CCE3" strokeOpacity="0.5" strokeWidth="1" />

        {/* Reflective Roadside Cat's-Eye Studs */}
        {[164, 224, 284, 344, 404, 464, 524, 584, 644].map((rx) => {
          const lit = rx <= xReq;
          return (
            <g key={rx}>
              <rect
                x={rx - 3.5}
                y="122.5"
                width="7"
                height="2.6"
                rx="1"
                fill={lit ? '#F5D9A6' : '#8C97B8'}
                opacity={timeOfDay === 'day' ? 0.4 : lit ? 0.96 : 0.28}
              />
              <rect
                x={rx - 3.5}
                y="164.5"
                width="7"
                height="2.6"
                rx="1"
                fill={lit ? '#F5D9A6' : '#8C97B8'}
                opacity={timeOfDay === 'day' ? 0.4 : lit ? 0.88 : 0.25}
              />
            </g>
          );
        })}

        {/* Layered Dual Headlight Beam Cones */}
        <polygon
          points={`${trackStart},132 ${Math.min(655, xReq)},104 ${Math.min(655, xReq)},167 ${trackStart},148`}
          fill="url(#st-ns-beam-outer)"
        />
        <polygon
          points={`${trackStart},136 ${Math.min(615, Math.round(trackStart + (xReq - trackStart) * 0.68))},124 ${Math.min(615, Math.round(trackStart + (xReq - trackStart) * 0.68))},151 ${trackStart},145`}
          fill="url(#st-ns-beam-core)"
          opacity="0.72"
        />

        {/* Sleek Realistic Miniature Sports Coupe Proportions */}
        <g transform="translate(36, 121)">
          {/* Ground shadow */}
          <ellipse cx="43" cy="30" rx="40" ry="3.2" fill="#0B0F1E" fillOpacity="0.35" />
          {/* Sculpted lower body */}
          <path
            d="M4 17.5C4 14.5 7 12.5 14 12L25 11.5L56 11.5L74 13.5C80.5 14.2 84.5 16.5 85 20V24.5C85 26 83.6 27 81.8 27H6.5C4.8 27 4 25.8 4 24.2V17.5Z"
            fill="#F4A4AD"
            stroke="#452637"
            strokeWidth="1.35"
          />
          {/* Aerodynamic cabin greenhouse */}
          <path
            d="M20 12L31 3.8C33.5 2.4 45 2.4 51.5 3.6L64 12Z"
            fill="#FFF7F4"
            stroke="#452637"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          {/* B-pillar + subtle shoulder highlight */}
          <line x1="44" y1="3.4" x2="46.5" y2="12" stroke="#452637" strokeWidth="1" opacity="0.55" />
          <line x1="12" y1="17" x2="74" y2="17.5" stroke="#FFFDFB" strokeOpacity="0.65" strokeWidth="1" />
          {/* Headlight & Tail lamp */}
          <ellipse cx="83.5" cy="18.2" rx="2.2" ry="2.8" fill="#FFF7E2" stroke="#F5D9A6" strokeWidth="0.9" />
          <rect x="4" y="15.5" width="3.2" height="4.8" rx="1" fill="#D12E47" />
          {/* Multi-spoke alloy wheels */}
          <circle cx="21" cy="26.5" r="5.6" fill="#32202B" />
          <circle cx="21" cy="26.5" r="2.7" fill="#F5D9A6" />
          <circle cx="21" cy="26.5" r="1" fill="#452637" />
          <circle cx="66" cy="26.5" r="5.6" fill="#32202B" />
          <circle cx="66" cy="26.5" r="2.7" fill="#F5D9A6" />
          <circle cx="66" cy="26.5" r="1" fill="#452637" />
        </g>

        {/* Required SSD Visibility Boundary Line & Tag */}
        <line x1={trackStart} y1="74" x2={xReq} y2="74" stroke="#F5D9A6" strokeWidth="2.1" />
        <line x1={xReq} y1="64" x2={xReq} y2="170" stroke="#F5D9A6" strokeWidth="1.7" strokeDasharray="4 3" />
        <circle cx={xReq} cy="74" r="4.5" fill="#F5D9A6" stroke="#374578" strokeWidth="1.5" />
        <rect
          x={Math.min(516, Math.max(126, xReq - 76))}
          y="53"
          width="152"
          height="21"
          rx="5"
          fill="#374578"
        />
        <text
          x={Math.min(592, Math.max(202, xReq))}
          y="67"
          textAnchor="middle"
          fill="#FFFDFB"
          fontSize="11"
          fontWeight="600"
          fontFamily="IBM Plex Mono, monospace"
        >
          Required SSD: {requiredSsdM} m
        </text>

        {/* Calibrated Distance Ruler + Measured Sight Distance Strip */}
        <rect x="0" y="170" width="680" height="54" fill="#F6F7FC" />
        {distanceTicks.map((d) => {
          const tx = xForMeters(d);
          return (
            <g key={d}>
              <line x1={tx} y1="170" x2={tx} y2="177" stroke="#9AA5C4" strokeWidth="1.2" />
              <text
                x={tx}
                y="188"
                textAnchor={d === 0 ? 'start' : 'middle'}
                fill="#5D668A"
                fontSize="10"
                fontFamily="IBM Plex Mono, monospace"
              >
                {d} m
              </text>
            </g>
          );
        })}

        {xMeas !== null ? (
          <g>
            <line
              x1={trackStart}
              y1="206"
              x2={xMeas}
              y2="206"
              stroke={hasDeficit ? '#D12E47' : '#0E7A56'}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <circle cx={xMeas} cy="206" r="4.2" fill={hasDeficit ? '#D12E47' : '#0E7A56'} />
            <text x="22" y="210" fill="#374578" fontSize="11" fontWeight="600" fontFamily="DM Sans, sans-serif">
              Measured:
            </text>
            <text
              x={Math.min(660, xMeas + 10)}
              y="210"
              textAnchor={xMeas > 510 ? 'end' : 'start'}
              fill={hasDeficit ? '#D12E47' : '#0E7A56'}
              fontSize="11"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              {measuredSsdM} m ({hasDeficit ? `-${requiredSsdM - measuredSsdM} m deficit` : `+${measuredSsdM - requiredSsdM} m margin`})
            </text>
          </g>
        ) : (
          <g>
            <line x1={trackStart} y1="206" x2="395" y2="206" stroke="#9AA5C4" strokeWidth="1.5" strokeDasharray="4 4" />
            <text x="22" y="210" fill="#374578" fontSize="11" fontWeight="600" fontFamily="DM Sans, sans-serif">
              Field Sightline:
            </text>
            <text x="658" y="210" textAnchor="end" fill="#5D668A" fontSize="11" fontWeight="600" fontFamily="DM Sans, sans-serif">
              Enter measured field distance below to evaluate margin
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

/**
 * INTERACTIVE CHECKPOINT JOURNEY STAGE (Primary Home: SpeedGuard)
 * Custom illustrated highway corridor between Entry and Exit gantry arches,
 * distance/duration/average-speed calculation readout, and an illustrated vehicle
 * activated strictly on user click.
 */
export function VirtualCheckpointRoadTrack({
  name = 'Virtual Checkpoint Pair',
  startKm,
  endKm,
  sectionLengthKm,
  validCount,
  minRequired,
  avgSectionSpeedKmh = null,
  verifiedPostedLimitKmh = null,
  onLocate = null,
}) {
  const reducedMotion = useReducedMotionPref();
  const [playing, setPlaying] = useState(false);

  const referenceKmh = avgSectionSpeedKmh || verifiedPostedLimitKmh || 60;
  const distKm = Math.max(0.1, Number(sectionLengthKm || Number(endKm) - Number(startKm) || 1));
  const estMinutes = Number(((distKm / referenceKmh) * 60).toFixed(1));
  const estSeconds = Math.round((distKm / referenceKmh) * 3600);
  const samplePct = Math.min(100, Math.round((validCount / Math.max(1, minRequired)) * 100));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-editorial text-[21px] font-semibold text-[#452637] leading-snug">
            {name}
          </h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[13px] text-[#6E4458] tabular-nums">
            <span className="font-mono">
              Km {Number(startKm).toFixed(1)} → Km {Number(endKm).toFixed(1)}
            </span>
            <span>·</span>
            <span>
              Posted limit:{' '}
              <strong className="font-mono text-[#452637]">
                {verifiedPostedLimitKmh ? `${verifiedPostedLimitKmh} km/h` : 'Unverified'}
              </strong>
            </span>
            <span>·</span>
            <span className="font-mono text-[#B45309]">
              {validCount}/{minRequired} valid crossings
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!reducedMotion && (
            <button
              type="button"
              onClick={() => setPlaying((v) => !v)}
              aria-pressed={playing}
              className={`st-focus-ring inline-flex items-center gap-1.5 rounded-[9px] border px-3 py-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                playing
                  ? 'border-[#B83F59] bg-[#B83F59] text-[#FFFDFB]'
                  : 'border-[#D9A7B0] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]'
              }`}
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? 'Pause Journey' : 'Run Journey'}</span>
            </button>
          )}
          {onLocate && <LocateMapButton compact label="Locate Section" onClick={onLocate} />}
        </div>
      </div>

      {/* Illustrated Highway Journey Stage */}
      <div className="relative overflow-hidden rounded-[16px] bg-[#FFFDFB] px-4 pt-5 pb-4 ring-1 ring-[#E3A7AF]/60">
        <div className="relative mx-auto max-w-[820px]">
          <svg
            viewBox="0 0 680 154"
            className="w-full h-auto block"
            role="img"
            aria-label={`Checkpoint journey between Km ${Number(startKm).toFixed(1)} and Km ${Number(endKm).toFixed(1)}, length ${distKm} km.`}
          >
            {/* Subtle warm sky wash */}
            <rect x="0" y="0" width="680" height="92" rx="8" fill="#FFF9F6" />

            {/* Distance Calculation Arc */}
            <path
              d="M96 42 Q340 8 584 42"
              fill="none"
              stroke="#D9A7B0"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />
            <rect x="242" y="12" width="196" height="24" rx="6" fill="#FFFDFB" stroke="#E3A7AF" strokeWidth="1" />
            <text x="340" y="28" textAnchor="middle" fill="#452637" fontSize="11.5" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
              d = {distKm.toFixed(2)} km · t ≈ {estMinutes} min
            </text>

            {/* Road Surface */}
            <rect x="24" y="90" width="632" height="36" rx="8" fill="#452637" />
            <line x1="32" y1="94" x2="648" y2="94" stroke="#FFFDFB" strokeOpacity="0.45" strokeWidth="1" />
            <line x1="32" y1="122" x2="648" y2="122" stroke="#FFFDFB" strokeOpacity="0.45" strokeWidth="1" />
            <line x1="38" y1="108" x2="642" y2="108" stroke="#F5D9A6" strokeWidth="2" strokeDasharray="14 11" />

            {/* Sample coverage fill strip along shoulder */}
            <rect
              x="96"
              y="126"
              width={Math.round((488 * samplePct) / 100)}
              height="3.5"
              rx="1.5"
              fill="#B83F59"
            />

            {/* Entry Gantry Arch (IN) */}
            <g transform="translate(56, 36)">
              <rect x="0" y="16" width="5.5" height="76" rx="2" fill="#5D4150" />
              <rect x="66" y="16" width="5.5" height="76" rx="2" fill="#5D4150" />
              <rect x="-4" y="10" width="80" height="20" rx="4" fill="#FFFDFB" stroke="#B83F59" strokeWidth="1.6" />
              <circle cx="10" cy="20" r="3" fill="#B83F59" />
              <text x="41" y="24" textAnchor="middle" fill="#452637" fontSize="10.5" fontWeight="700" fontFamily="Barlow Condensed, sans-serif">
                GATE IN
              </text>
              <text x="36" y="108" textAnchor="middle" fill="#452637" fontSize="11" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
                Km {Number(startKm).toFixed(1)}
              </text>
            </g>

            {/* Exit Gantry Arch (OUT) */}
            <g transform="translate(552, 36)">
              <rect x="0" y="16" width="5.5" height="76" rx="2" fill="#5D4150" />
              <rect x="66" y="16" width="5.5" height="76" rx="2" fill="#5D4150" />
              <rect x="-4" y="10" width="80" height="20" rx="4" fill="#FFFDFB" stroke="#0E7A56" strokeWidth="1.6" />
              <circle cx="10" cy="20" r="3" fill="#0E7A56" />
              <text x="41" y="24" textAnchor="middle" fill="#452637" fontSize="10.5" fontWeight="700" fontFamily="Barlow Condensed, sans-serif">
                GATE OUT
              </text>
              <text x="36" y="108" textAnchor="middle" fill="#452637" fontSize="11" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
                Km {Number(endKm).toFixed(1)}
              </text>
            </g>
          </svg>

          {/* Detailed Miniature Vehicle — Animates ONLY when user clicks Run Journey */}
          <motion.div
            aria-hidden="true"
            initial={{ left: '15%' }}
            animate={playing && !reducedMotion ? { left: ['15%', '81%'] } : { left: '15%' }}
            transition={
              playing && !reducedMotion
                ? { duration: 3.2, repeat: Infinity, ease: 'linear' }
                : { duration: 0.25 }
            }
            className="pointer-events-none absolute top-[57%] -translate-x-1/2 -translate-y-1/2"
          >
            <svg width="46" height="22" viewBox="0 0 46 22" fill="none">
              <rect x="2" y="7" width="40" height="10" rx="4.5" fill="#F4A4AD" stroke="#452637" strokeWidth="1.3" />
              <path d="M11 7L17.5 2H29L35 7Z" fill="#FFFDFB" stroke="#452637" strokeWidth="1.15" />
              <circle cx="11.5" cy="17.5" r="3.3" fill="#452637" />
              <circle cx="11.5" cy="17.5" r="1.4" fill="#F5D9A6" />
              <circle cx="33.5" cy="17.5" r="3.3" fill="#452637" />
              <circle cx="33.5" cy="17.5" r="1.4" fill="#F5D9A6" />
              <circle cx="41.5" cy="11.5" r="1.8" fill="#F5D9A6" />
            </svg>
          </motion.div>
        </div>

        {/* Formula Relationship Readout (d / t = v) */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 border-t border-[#E3A7AF]/45 pt-3 font-mono text-[12.5px] text-[#6E4458] tabular-nums">
          <span>
            Distance <strong className="text-[#452637]">{distKm.toFixed(2)} km</strong>
          </span>
          <span>
            Indicative Duration <strong className="text-[#452637]">{estMinutes} min ({estSeconds} s)</strong>
          </span>
          <span>
            Section Avg Speed{' '}
            <strong className={avgSectionSpeedKmh !== null ? 'text-[#B83F59]' : 'text-[#8F6074]'}>
              {avgSectionSpeedKmh !== null ? `${avgSectionSpeedKmh} km/h` : `Withheld (ref ${referenceKmh} km/h)`}
            </strong>
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Legacy compatibility export routed cleanly to the new handcrafted HangingDetailTab.
 */
export function SuspendedDetailTrigger({
  title,
  meta = null,
  active = false,
  accentTone = 'rose',
  onClick,
}) {
  return (
    <HangingDetailTab
      title={title}
      meta={meta}
      active={active}
      tone={accentTone}
      onClick={onClick}
    />
  );
}

/**
 * Single Separately Opening Detail Sheet Host (Mounted once in AnalyticsWorkspace).
 * Unfolds smoothly beside the active visualisation without squeezing inline content or covering the map.
 */
export function SuspendedDetailPanelHost({ panel, mapOpen, onClose }) {
  const reducedMotion = useReducedMotionPref();
  const cardRef = useRef(null);

  useEffect(() => {
    if (!panel) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panel, onClose]);

  const isTwilight = panel?.tone === 'twilight';
  const widthClass = panel?.wide ? 'md:w-[540px]' : 'md:w-[428px]';

  return (
    <AnimatePresence>
      {panel && (
        <>
          <div
            aria-hidden="true"
            onClick={onClose}
            className="fixed inset-0 z-30 bg-[#452637]/10"
          />

          <motion.aside
            ref={cardRef}
            key={panel.id}
            role="dialog"
            data-suspended-detail-panel="true"
            aria-label={panel.title}
            initial={reducedMotion ? false : { opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.985 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: MOTION_EASE.gentle }}
            className={`fixed z-40 flex flex-col overflow-hidden rounded-[18px] border bg-[#FFFDFB] text-[#452637] shadow-[0_24px_64px_rgba(69,38,55,0.2)]
              inset-x-3 bottom-3 max-h-[80vh]
              md:inset-x-auto md:top-[126px] md:bottom-5 md:max-h-none ${widthClass} ${
                mapOpen ? 'md:left-[86px]' : 'md:right-5'
              } ${isTwilight ? 'border-[#B5BEDB]' : 'border-[#E3A7AF]'}`}
          >
            {/* Delicate Champagne-Berry Attachment Strip */}
            <div
              className={`h-[3.5px] w-full shrink-0 ${
                isTwilight
                  ? 'bg-gradient-to-r from-[#374578] via-[#F5D9A6] to-[#374578]'
                  : 'bg-gradient-to-r from-[#B83F59] via-[#F5D9A6] to-[#E3A7AF]'
              }`}
            />

            <div
              className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${
                isTwilight
                  ? 'border-[#C6CCE3]/70 bg-[#F4F6FC]'
                  : 'border-[#E3A7AF]/60 bg-[#FFF7F4]'
              }`}
            >
              <div className="min-w-0">
                {panel.eyebrow && (
                  <div
                    className={`text-[12px] font-medium ${
                      isTwilight ? 'text-[#374578]' : 'text-[#B83F59]'
                    }`}
                  >
                    {panel.eyebrow}
                  </div>
                )}
                <h3 className="mt-0.5 font-editorial text-[20px] font-semibold leading-snug text-[#452637]">
                  {panel.title}
                </h3>
                {panel.subtitle && (
                  <p className="mt-0.5 text-[13px] text-[#6E4458]">{panel.subtitle}</p>
                )}
              </div>

              <CloseInstrumentButton onClick={onClose} ariaLabel={`Close ${panel.title}`} />
            </div>

            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.22, delay: 0.05 }}
              className="flex-1 overflow-y-auto st-scroll-blossom p-5 text-[14px] leading-relaxed text-[#452637]"
            >
              {panel.content}
            </motion.div>

            {panel.footer && (
              <div className="shrink-0 border-t border-[#E3A7AF]/55 bg-[#FFF9F6] px-5 py-3.5">
                {panel.footer}
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
