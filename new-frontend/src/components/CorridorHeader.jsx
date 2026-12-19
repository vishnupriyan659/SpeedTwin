import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  ChevronDown,
  BarChart3,
  Check,
  Tag,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Map as MapIcon,
  Satellite,
  Box,
  Search,
  X,
} from 'lucide-react';
import { DECISION_META } from '../adapters/previewDataAdapter.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import { MOTION_TRANSITION } from '../motion/motionTokens.js';
import { PopoverSurface, useReducedMotionPref } from './MotionPrimitives.jsx';
import DataProvenanceBadge from './DataProvenanceBadge.jsx';
import { isBackendConfigured } from '../services/speedtwinApiClient.js';
import { useAppStore } from '../store/useAppStore.js';

const ALL_VIEW_MODES = [
  { id: 'street', label: 'Street Map', shortLabel: 'Street', icon: MapIcon },
  { id: 'satellite', label: 'Satellite', shortLabel: 'Satellite', icon: Satellite },
  { id: '3d', label: '3D Digital Twin', shortLabel: '3D', icon: Box },
];

const VIEW_MODES = FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN
  ? ALL_VIEW_MODES
  : ALL_VIEW_MODES.filter((m) => m.id !== '3d');

const LABEL_MODE_CYCLE = [
  { id: 'minimal', label: 'Minimal' },
  { id: 'detailed', label: 'Detailed' },
  { id: 'selected', label: 'Selected' },
  { id: 'hidden', label: 'Off' },
];

export default function CorridorHeader({ corridor }) {
  const reducedMotion = useReducedMotionPref();
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const dropdownRef = useRef(null);
  const searchRef = useRef(null);

  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const mapBundle = useAppStore((s) => s.mapBundle);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const mapMode = useAppStore((s) => s.mapMode);
  const setMapMode = useAppStore((s) => s.setMapMode);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const setAnalysisWorkspaceOpen = useAppStore((s) => s.setAnalysisWorkspaceOpen);
  const labelMode = useAppStore((s) => s.labelMode);
  const setLabelMode = useAppStore((s) => s.setLabelMode);
  const labelFontSize = useAppStore((s) => s.labelFontSize);
  const setLabelFontSize = useAppStore((s) => s.setLabelFontSize);
  const inspectorCollapsed = useAppStore((s) => s.inspectorCollapsed);
  const toggleInspectorCollapsed = useAppStore((s) => s.toggleInspectorCollapsed);

  useEffect(() => {
    const onDocClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setSelectorOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Search segments, road contexts, safety zones, and POIs
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !mapBundle?.segments) return [];

    const matches = [];
    const seenSegIds = new Set();

    // Direct segment number or roadContext / zone match
    for (const seg of mapBundle.segments) {
      const segNumStr = String(seg.segmentNumber);
      const segTag = `segment ${segNumStr}`;
      const segShort = `seg ${segNumStr}`;
      const haystack = `${segTag} ${segShort} ${seg.roadContext || ''} ${seg.safetyZoneName || ''} ${seg.decision || ''}`.toLowerCase();
      if (segNumStr === q || haystack.includes(q)) {
        if (!seenSegIds.has(seg.id)) {
          seenSegIds.add(seg.id);
          matches.push({
            id: seg.id,
            segmentNumber: seg.segmentNumber,
            title: `Segment ${seg.segmentNumber}`,
            subtitle: seg.roadContext,
            km: `${seg.startKm.toFixed(2)} km`,
            decision: seg.decision,
            exact: segNumStr === q,
          });
        }
      }
    }

    // Matching corridor POIs
    for (const lm of mapBundle.landmarks || []) {
      const hay = `${lm.label} ${lm.detail || ''} ${lm.type || ''}`.toLowerCase();
      if (hay.includes(q)) {
        const seg = mapBundle.segments.find((s) => s.segmentNumber === lm.segmentNumber);
        if (seg && !seenSegIds.has(seg.id)) {
          seenSegIds.add(seg.id);
          matches.push({
            id: seg.id,
            segmentNumber: seg.segmentNumber,
            title: lm.label,
            subtitle: `Segment ${seg.segmentNumber} · ${seg.roadContext}`,
            km: `${seg.startKm.toFixed(2)} km`,
            decision: seg.decision,
            exact: false,
          });
        }
      }
    }

    matches.sort((a, b) => Number(b.exact) - Number(a.exact) || a.segmentNumber - b.segmentNumber);
    return matches.slice(0, 7);
  }, [searchQuery, mapBundle]);

  const handleCycleLabelMode = () => {
    const idx = LABEL_MODE_CYCLE.findIndex((m) => m.id === labelMode);
    const next = LABEL_MODE_CYCLE[(idx + 1) % LABEL_MODE_CYCLE.length];
    setLabelMode(next.id);
  };

  if (!corridor) return null;

  const currentLabelMeta =
    LABEL_MODE_CYCLE.find((m) => m.id === labelMode) || LABEL_MODE_CYCLE[0];

  return (
    <div className="relative z-30 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 border-b border-white/10 bg-[#031C24]/96 px-3 py-1.5 md:px-4 lg:grid lg:grid-cols-[1fr_auto_1fr] shrink-0">
      {/* Left: Corridor Switcher + Search Segment / Road */}
      <div className="flex items-center gap-2 min-w-0 lg:justify-self-start">
        <div ref={dropdownRef} className="relative flex items-center gap-x-2 min-w-0">
          <span className="hidden 2xl:inline font-display text-[10px] font-semibold tracking-[0.16em] text-[#35DFC0] uppercase whitespace-nowrap">
            TAMIL NADU
          </span>
          <span className="hidden 2xl:inline text-white/20" aria-hidden="true">
            /
          </span>

          <button
            type="button"
            onClick={() => setSelectorOpen((o) => !o)}
            aria-expanded={selectorOpen}
            aria-label="Switch highway corridor"
            className="group inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 transition-colors hover:bg-white/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35DFC0] cursor-pointer whitespace-nowrap"
          >
            <h1 className="font-display text-base md:text-[18px] font-extrabold tracking-[-0.02em] text-[#F4F8FA]">
              {corridor.code}
            </h1>
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#A3B9BE] transition-transform duration-150 group-hover:text-[#35DFC0] ${
                selectorOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <span className="hidden xl:inline truncate max-w-[185px] text-xs font-medium text-[#CFE0E4]">
            {corridor.name}
          </span>

          <span className="hidden 2xl:inline-flex">
            <DataProvenanceBadge
              state={isBackendConfigured() ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
              compact
            />
          </span>

          {selectedSegmentId && (
            <button
              type="button"
              onClick={deselectSegment}
              className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg border border-[#35DFC0]/35 bg-[#35DFC0]/12 px-2 py-0.5 text-[11px] font-medium text-[#35DFC0] hover:bg-[#35DFC0]/22 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Fit all</span>
            </button>
          )}

          {/* Corridor Switcher Dropdown */}
          <PopoverSurface
            open={selectorOpen}
            className="absolute left-0 top-9 z-50 w-[min(315px,90vw)] rounded-2xl border border-white/14 bg-[#082C35]/98 p-2 shadow-2xl backdrop-blur-md"
          >
            <div className="px-3 py-1 text-[11px] font-medium text-[#A3B9BE]">
              Select Tamil Nadu Corridor
            </div>
            <div className="space-y-1">
              {corridors.map((c) => {
                const isSelected = c.id === activeCorridorId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      selectCorridor(c.id);
                      setSelectorOpen(false);
                    }}
                    className={`st-interactive flex w-full items-start justify-between rounded-xl px-3 py-2 text-left cursor-pointer ${
                      isSelected
                        ? 'bg-[#35DFC0]/14 text-[#F4F8FA]'
                        : 'text-[#D6E6EA] hover:bg-white/6'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-sm font-bold text-[#F4F8FA]">
                          {c.code}
                        </span>
                        <span className="text-[11px] text-[#A3B9BE] tabular-nums">
                          {c.lengthKm} km · {c.segmentCount} seg
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-[#A3B9BE]">{c.name}</div>
                    </div>
                    {isSelected && <Check className="mt-0.5 h-4 w-4 text-[#35DFC0] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </PopoverSurface>
        </div>

        {/* Search Road, Segment or Location */}
        <div ref={searchRef} className="relative hidden md:block">
          <div className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#082C35]/90 px-2.5 py-1 transition-colors focus-within:border-[#35DFC0]/60">
            <Search className="h-3.5 w-3.5 text-[#8FA8AE] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchResults.length > 0) {
                  selectSegment(searchResults[0].id, { focusCamera: true });
                  setSearchOpen(false);
                } else if (e.key === 'Escape') {
                  setSearchOpen(false);
                }
              }}
              placeholder="Search segment, school, junction..."
              aria-label="Search road or segment"
              className="w-[155px] lg:w-[195px] bg-transparent text-xs text-[#F4F8FA] placeholder-[#8FA8AE] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Clear search"
                className="text-[#8FA8AE] hover:text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <PopoverSurface
            open={searchOpen && searchQuery.trim().length > 0}
            className="absolute left-0 top-9 z-50 w-[290px] rounded-2xl border border-white/14 bg-[#082C35]/98 p-1.5 shadow-2xl backdrop-blur-md"
          >
            {searchResults.length === 0 ? (
              <div className="px-3 py-2 text-xs text-[#9BB3B9]">
                No matching segments or locations
              </div>
            ) : (
              <div className="space-y-0.5">
                {searchResults.map((res) => {
                  const meta = DECISION_META[res.decision] || DECISION_META.CANNOT_ASSESS;
                  return (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => {
                        selectSegment(res.id, { focusCamera: true });
                        setSearchOpen(false);
                      }}
                      className="st-interactive flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-white/8 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="truncate font-display text-xs font-bold text-[#F4F8FA]">
                            {res.title}
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-[#A3B9BE]">{res.subtitle}</div>
                      </div>
                      <span className="shrink-0 text-[10px] text-[#8FA8AE] tabular-nums">
                        {res.km}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </PopoverSurface>
        </div>
      </div>

      {/* Center: Map Viewing Mode Selector with smooth gliding active pill */}
      <div
        role="tablist"
        aria-label="Map viewing mode"
        className="flex items-center justify-center gap-0.5 rounded-xl border border-white/12 bg-[#02141B] p-0.5 shrink-0 lg:justify-self-center"
      >
        {VIEW_MODES.map((m) => {
          const Icon = m.icon;
          const active = mapMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMapMode(m.id)}
              className={`st-focus-ring relative inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1 text-[11px] sm:text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                active ? 'text-[#35DFC0]' : 'text-[#A3B9BE] hover:text-[#F4F8FA]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={reducedMotion ? undefined : 'overview-mode-indicator'}
                  transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.tabSlide}
                  className="absolute inset-0 rounded-lg bg-[#0E3A47] ring-1 ring-[#35DFC0]/35 shadow-sm"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
              <span className="relative z-10 hidden sm:inline">{m.label}</span>
              <span className="relative z-10 sm:hidden">{m.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Label Mode + Size Slider, Analysis & Inspector Collapse */}
      <div className="flex items-center gap-1.5 shrink-0 lg:justify-self-end">
        <div className="hidden xl:flex items-center gap-2 rounded-xl border border-white/12 bg-[#082C35]/90 px-2.5 py-1">
          <button
            type="button"
            onClick={handleCycleLabelMode}
            title="Cycle label mode (Minimal / Detailed / Selected / Off)"
            className={`st-interactive st-focus-ring inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
              labelMode !== 'hidden' ? 'text-[#35DFC0]' : 'text-[#A3B9BE] hover:text-white'
            }`}
          >
            <Tag className="h-3 w-3" />
            <span>{currentLabelMeta.label}</span>
          </button>

          <div className="h-3 w-px bg-white/14" />

          <label className="flex items-center gap-1.5 text-[11px] text-[#A3B9BE] tabular-nums">
            <span className="sr-only">Geographical label font size</span>
            <input
              type="range"
              min={10}
              max={16}
              step={1}
              value={labelFontSize}
              onChange={(e) => setLabelFontSize(Number(e.target.value))}
              aria-label="Adjust map label size"
              className="h-1 w-14 cursor-pointer accent-[#35DFC0]"
            />
            <span className="w-7 text-right font-medium text-[#D6E6EA]">{labelFontSize}px</span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => setAnalysisWorkspaceOpen(true)}
          className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#082C35] px-2.5 py-1 text-xs font-medium text-[#E4F2F5] hover:border-[#35DFC0]/55 hover:text-[#35DFC0] cursor-pointer whitespace-nowrap"
        >
          <BarChart3 className="h-3.5 w-3.5 text-[#35DFC0]" />
          <span className="hidden sm:inline">Analysis</span>
        </button>

        <button
          type="button"
          onClick={toggleInspectorCollapsed}
          title={inspectorCollapsed ? 'Expand inspector panel' : 'Collapse inspector panel'}
          aria-label={inspectorCollapsed ? 'Expand inspector panel' : 'Collapse inspector panel'}
          className="st-interactive st-focus-ring hidden md:inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#082C35] px-2 py-1 text-xs font-medium text-[#CFE0E4] hover:border-white/25 hover:text-white cursor-pointer whitespace-nowrap"
        >
          {inspectorCollapsed ? (
            <>
              <PanelRightOpen className="h-3.5 w-3.5 text-[#35DFC0]" />
              <span>Inspector</span>
            </>
          ) : (
            <PanelRightClose className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}
