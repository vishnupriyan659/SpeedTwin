import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Minus,
  RotateCcw,
  RotateCw,
  ChevronUp,
  ChevronDown,
  Compass,
  Scan,
  Maximize2,
  Minimize2,
  Layers,
  Map as MapIcon,
  Satellite,
  Box,
  Check,
  Orbit,
  Eye,
  Cuboid,
} from 'lucide-react';
import { COLOUR_MODES } from '../adapters/previewDataAdapter.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import { MOTION_EASE } from '../motion/motionTokens.js';
import { PopoverSurface, useReducedMotionPref } from './MotionPrimitives.jsx';
import { useAppStore } from '../store/useAppStore.js';

const ALL_MAP_MODES = [
  { id: 'street', label: 'Street Map', short: 'Street', icon: MapIcon },
  { id: 'satellite', label: 'Satellite', short: 'Satellite', icon: Satellite },
  { id: '3d', label: '3D Digital Twin', short: '3D Twin', icon: Box },
];

const MAP_MODES = FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN
  ? ALL_MAP_MODES
  : ALL_MAP_MODES.filter((m) => m.id !== '3d');

const LABEL_MODES = [
  { id: 'minimal', label: 'Minimal' },
  { id: 'detailed', label: 'Detailed' },
  { id: 'selected', label: 'Selected' },
  { id: 'hidden', label: 'Hidden' },
];

function RailActionButton({
  onClick,
  ariaLabel,
  ariaExpanded,
  tooltipLabel,
  tooltipDetail,
  active = false,
  muted = false,
  reducedMotion,
  onShowTip,
  onHideTip,
  children,
}) {
  const handleEnter = (e) => {
    const btnRect = e.currentTarget.getBoundingClientRect();
    const parentRect = e.currentTarget.closest('[data-map-controls-root]')?.getBoundingClientRect();
    if (!parentRect) return;
    onShowTip({
      label: tooltipLabel,
      detail: tooltipDetail || null,
      y: btnRect.top - parentRect.top + btnRect.height / 2,
    });
  };

  return (
    <motion.button
      type="button"
      onClick={onClick}
      onMouseEnter={handleEnter}
      onMouseLeave={onHideTip}
      onFocus={handleEnter}
      onBlur={onHideTip}
      whileHover={reducedMotion ? undefined : { scale: 1.06 }}
      whileTap={reducedMotion ? undefined : { scale: 0.92 }}
      transition={{ duration: 0.14, ease: MOTION_EASE.out }}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      className={`group st-focus-ring flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg transition-colors duration-150 cursor-pointer ${
        active
          ? 'bg-[#35DFC0]/20 text-[#5DF2BC] ring-1 ring-[#5DF2BC]/35'
          : muted
            ? 'text-[#D6E6EA]/55 hover:bg-[#0E3F4B] hover:text-[#5DF2BC]'
            : 'text-[#DCE9ED] hover:bg-[#0E3F4B] hover:text-[#5DF2BC]'
      }`}
    >
      {children}
    </motion.button>
  );
}

export default function MapControls({ onToggleFullscreen, isFullscreen }) {
  const [layersOpen, setLayersOpen] = useState(false);
  const [hoveredTip, setHoveredTip] = useState(null);
  const containerRef = useRef(null);

  const reducedMotion = useReducedMotionPref();
  const introComplete = useAppStore((s) => s.introComplete);
  const mapMode = useAppStore((s) => s.mapMode);
  const setMapMode = useAppStore((s) => s.setMapMode);
  const cameraState = useAppStore((s) => s.cameraState);
  const colourMode = useAppStore((s) => s.colourMode);
  const setColourMode = useAppStore((s) => s.setColourMode);
  const showSafetyZones = useAppStore((s) => s.showSafetyZones);
  const toggleSafetyZones = useAppStore((s) => s.toggleSafetyZones);
  const showSchoolsHospitals = useAppStore((s) => s.showSchoolsHospitals);
  const toggleSchoolsHospitals = useAppStore((s) => s.toggleSchoolsHospitals);
  const showJunctions = useAppStore((s) => s.showJunctions);
  const toggleJunctions = useAppStore((s) => s.toggleJunctions);
  const showPois = useAppStore((s) => s.showPois);
  const togglePois = useAppStore((s) => s.togglePois);
  const labelMode = useAppStore((s) => s.labelMode);
  const setLabelMode = useAppStore((s) => s.setLabelMode);
  const labelFontSize = useAppStore((s) => s.labelFontSize);
  const setLabelFontSize = useAppStore((s) => s.setLabelFontSize);
  const autoRotate3D = useAppStore((s) => s.autoRotate3D);
  const toggleAutoRotate3D = useAppStore((s) => s.toggleAutoRotate3D);
  const triggerCameraCommand = useAppStore((s) => s.triggerCameraCommand);
  const deselectSegment = useAppStore((s) => s.deselectSegment);

  useEffect(() => {
    const onOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setLayersOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const showTip = useCallback((tip) => setHoveredTip(tip), []);
  const hideTip = useCallback(() => setHoveredTip(null), []);

  const bearingDeg = Number.isFinite(cameraState?.bearing) ? cameraState.bearing : 0;
  const pitchDeg = Number.isFinite(cameraState?.pitch) ? cameraState.pitch : 0;
  const zoomVal = Number.isFinite(cameraState?.zoom) ? cameraState.zoom.toFixed(1) : null;
  const showControls = reducedMotion || introComplete;

  return (
    <motion.div
      ref={containerRef}
      data-map-controls-root
      initial={reducedMotion ? false : { opacity: 0, x: 14 }}
      animate={showControls ? { opacity: 1, x: 0 } : { opacity: 0, x: 14 }}
      transition={
        reducedMotion ? { duration: 0 } : { duration: 0.42, delay: 0.24, ease: MOTION_EASE.out }
      }
      className="relative flex flex-col items-end gap-2"
    >
      {/* Descriptive Hover Tooltip positioned cleanly beside the rail (never clipped by scroll) */}
      <AnimatePresence>
        {hoveredTip && !layersOpen && (
          <motion.div
            key="map-rail-tooltip"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, x: 5 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 4 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.14, ease: MOTION_EASE.out }}
            style={{ top: `${hoveredTip.y}px` }}
            className="pointer-events-none absolute right-full mr-2.5 z-50 -translate-y-1/2 hidden sm:flex items-center gap-1.5 rounded-lg border border-white/18 bg-[#031B23]/96 px-2.5 py-1 text-[11px] font-medium text-[#F4F8FA] shadow-[0_8px_24px_rgba(2,14,20,0.55)] backdrop-blur-md whitespace-nowrap"
          >
            <span>{hoveredTip.label}</span>
            {hoveredTip.detail && (
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#5DF2BC] tabular-nums">
                {hoveredTip.detail}
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Vertical Geographical & Camera Controls Rail */}
      <div
        role="toolbar"
        aria-label={
          FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN
            ? 'Map navigation and 3D camera controls'
            : 'Map navigation controls'
        }
        onMouseLeave={hideTip}
        className="flex max-h-[calc(100vh-190px)] flex-col items-center gap-0.5 overflow-y-auto st-scroll rounded-2xl border border-white/16 bg-[#031B23]/92 p-1 shadow-[0_12px_32px_rgba(2,14,20,0.55)] ring-1 ring-black/25 backdrop-blur-md"
      >
        {/* 1-2: Zoom In / Zoom Out */}
        <RailActionButton
          onClick={() => triggerCameraCommand('zoomIn')}
          ariaLabel="Zoom in"
          tooltipLabel="Zoom in"
          tooltipDetail={zoomVal ? `Z${zoomVal}` : null}
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          <Plus className="h-3.5 w-3.5 transition-transform duration-150 group-hover:scale-110" />
        </RailActionButton>

        <RailActionButton
          onClick={() => triggerCameraCommand('zoomOut')}
          ariaLabel="Zoom out"
          tooltipLabel="Zoom out"
          tooltipDetail={zoomVal ? `Z${zoomVal}` : null}
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          <Minus className="h-3.5 w-3.5 transition-transform duration-150 group-hover:scale-110" />
        </RailActionButton>

        <div className="my-0.5 h-px w-5 bg-white/12 shrink-0" />

        {/* 3-4: Rotate Left / Rotate Right */}
        <RailActionButton
          onClick={() => triggerCameraCommand('rotateLeft')}
          ariaLabel="Rotate left"
          tooltipLabel="Rotate left 30°"
          tooltipDetail={`${bearingDeg}°`}
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          <RotateCcw className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-rotate-25" />
        </RailActionButton>

        <RailActionButton
          onClick={() => triggerCameraCommand('rotateRight')}
          ariaLabel="Rotate right"
          tooltipLabel="Rotate right 30°"
          tooltipDetail={`${bearingDeg}°`}
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          <RotateCw className="h-3.5 w-3.5 transition-transform duration-200 group-hover:rotate-25" />
        </RailActionButton>

        {/* 5-6: Tilt Up / Tilt Down */}
        <RailActionButton
          onClick={() => triggerCameraCommand('tiltUp')}
          ariaLabel="Tilt up"
          tooltipLabel="Tilt perspective up"
          tooltipDetail={`${pitchDeg}°`}
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          <ChevronUp className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-y-0.5" />
        </RailActionButton>

        <RailActionButton
          onClick={() => triggerCameraCommand('tiltDown')}
          ariaLabel="Tilt down"
          tooltipLabel="Tilt perspective down"
          tooltipDetail={`${pitchDeg}°`}
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          <ChevronDown className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-y-0.5" />
        </RailActionButton>

        <div className="my-0.5 h-px w-5 bg-white/12 shrink-0" />

        {/* 7-8: Top View / Isometric View (3D inspection presets — gated behind feature flag) */}
        {FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && (
          <>
            <RailActionButton
              onClick={() => triggerCameraCommand('topView')}
              ariaLabel="Top view"
              tooltipLabel="Top-down view"
              active={pitchDeg <= 5}
              reducedMotion={reducedMotion}
              onShowTip={showTip}
              onHideTip={hideTip}
            >
              <Eye className="h-3.5 w-3.5" />
            </RailActionButton>

            <RailActionButton
              onClick={() => triggerCameraCommand('isometricView')}
              ariaLabel="Isometric view"
              tooltipLabel="Isometric angled view"
              active={pitchDeg > 25}
              reducedMotion={reducedMotion}
              onShowTip={showTip}
              onHideTip={hideTip}
            >
              <Cuboid className="h-3.5 w-3.5" />
            </RailActionButton>
          </>
        )}

        {/* 9: Reset Orientation / North */}
        <RailActionButton
          onClick={() => triggerCameraCommand('resetNorth')}
          ariaLabel="Reset orientation"
          tooltipLabel="Reset orientation to North"
          tooltipDetail={Math.abs(bearingDeg) > 1 ? `${bearingDeg}°` : 'N'}
          active={Math.abs(bearingDeg) > 1}
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          <Compass
            className="h-3.5 w-3.5 transition-transform duration-150"
            style={{ transform: `rotate(${-bearingDeg}deg)` }}
          />
        </RailActionButton>

        {/* 10: Fit Complete Corridor */}
        <RailActionButton
          onClick={() => {
            deselectSegment();
            triggerCameraCommand('fitCorridor');
          }}
          ariaLabel="Fit corridor"
          tooltipLabel="Fit complete corridor"
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          <Scan className="h-3.5 w-3.5 transition-transform duration-150 group-hover:scale-110" />
        </RailActionButton>

        {/* 11: Auto-Rotate Toggle (3D Digital Twin — gated behind feature flag) */}
        {FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && (
          <RailActionButton
            onClick={() => {
              if (mapMode !== '3d') {
                setMapMode('3d');
              }
              toggleAutoRotate3D();
            }}
            ariaLabel="Toggle 3D auto-rotate"
            tooltipLabel={
              mapMode === '3d'
                ? autoRotate3D
                  ? 'Pause 3D auto-rotate'
                  : 'Enable gentle 3D auto-rotate'
                : 'Switch to 3D Digital Twin & auto-rotate'
            }
            active={mapMode === '3d' && autoRotate3D}
            muted={mapMode !== '3d'}
            reducedMotion={reducedMotion}
            onShowTip={showTip}
            onHideTip={hideTip}
          >
            <Orbit className={`h-3.5 w-3.5 ${mapMode === '3d' && autoRotate3D ? 'animate-spin' : ''}`} />
          </RailActionButton>
        )}

        <div className="my-0.5 h-px w-5 bg-white/12 shrink-0" />

        {/* Layers, Colour Modes & Granular Filter Popover */}
        <RailActionButton
          onClick={() => {
            setHoveredTip(null);
            setLayersOpen((o) => !o);
          }}
          ariaLabel="Map layers and settings"
          ariaExpanded={layersOpen}
          tooltipLabel="Map layers, colour modes & POIs"
          active={layersOpen}
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          <Layers className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-y-0.5" />
        </RailActionButton>

        {/* 12: Fullscreen Toggle */}
        <RailActionButton
          onClick={onToggleFullscreen}
          ariaLabel={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          tooltipLabel={isFullscreen ? 'Exit fullscreen' : 'Fullscreen workspace'}
          active={isFullscreen}
          reducedMotion={reducedMotion}
          onShowTip={showTip}
          onHideTip={hideTip}
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5 transition-transform duration-150 group-hover:scale-95" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5 transition-transform duration-150 group-hover:scale-110" />
          )}
        </RailActionButton>
      </div>

      {/* Layers, Modes, Labels & Granular POI Filters Popover */}
      <PopoverSurface
        open={layersOpen}
        className="absolute right-10 sm:right-11 top-0 z-40 max-h-[min(78vh,560px)] w-[min(296px,calc(100vw-68px))] overflow-y-auto st-scroll rounded-2xl border border-white/14 bg-[#082C35]/98 p-3.5 shadow-2xl backdrop-blur-md"
      >
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="font-display text-xs font-bold tracking-wide text-[#F4F8FA] uppercase">
              Map Layers & Display
            </h3>
            <button
              type="button"
              onClick={() => setLayersOpen(false)}
              className="text-xs font-semibold text-[#35DFC0] hover:text-white cursor-pointer"
            >
              Done
            </button>
          </div>

          {/* Viewing Modes */}
          <div className="mb-3">
            <div className="mb-1.5 text-[11px] font-medium text-[#A3B9BE]">Viewing Mode</div>
            <div
              className={`grid ${
                MAP_MODES.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
              } gap-1 rounded-xl bg-[#031C24] p-1`}
            >
              {MAP_MODES.map((m) => {
                const Icon = m.icon;
                const active = mapMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMapMode(m.id)}
                    className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0E3A47] text-[#35DFC0]'
                        : 'text-[#A3B9BE] hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{m.short}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Label Modes + Size Slider (10px - 16px) */}
          <div className="mb-3 rounded-xl border border-white/10 bg-[#031C24] p-2.5 space-y-2.5">
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-[#A3B9BE]">
                Geographical Labels
              </div>
              <div className="grid grid-cols-4 gap-1">
                {LABEL_MODES.map((lm) => {
                  const active = labelMode === lm.id;
                  return (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => setLabelMode(lm.id)}
                      className={`rounded-lg py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#35DFC0]/18 text-[#35DFC0] ring-1 ring-[#35DFC0]/40'
                          : 'bg-white/5 text-[#A3B9BE] hover:text-white'
                      }`}
                    >
                      {lm.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-[#A3B9BE] tabular-nums">
                <span>Label font size</span>
                <span className="font-semibold text-[#F4F8FA]">{labelFontSize}px</span>
              </div>
              <input
                type="range"
                min={10}
                max={16}
                step={1}
                value={labelFontSize}
                onChange={(e) => setLabelFontSize(Number(e.target.value))}
                aria-label="Adjust map label size"
                className="h-1.5 w-full cursor-pointer accent-[#35DFC0]"
              />
            </div>
          </div>

          {/* Granular Corridor Overlays & POI Filters */}
          <div className="mb-3 rounded-xl border border-white/10 bg-[#031C24] p-2.5 space-y-2">
            <div className="text-[11px] font-medium text-[#A3B9BE]">Corridor Overlays & POIs</div>
            {[
              { label: 'Safety review zones', checked: showSafetyZones, onToggle: toggleSafetyZones },
              { label: 'Schools & hospitals', checked: showSchoolsHospitals, onToggle: toggleSchoolsHospitals },
              { label: 'Highway junctions', checked: showJunctions, onToggle: toggleJunctions },
              { label: 'Bus stops & crossings', checked: showPois, onToggle: togglePois },
            ].map((item) => (
              <label
                key={item.label}
                className="flex items-center justify-between text-xs text-[#D6E6EA] cursor-pointer"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={item.onToggle}
                  className="h-3.5 w-3.5 accent-[#35DFC0]"
                />
              </label>
            ))}
          </div>

          {/* All 6 Risk & Operational Colour Modes */}
          <div>
            <div className="mb-1.5 text-[11px] font-medium text-[#A3B9BE]">
              Corridor Colour Mode
            </div>
            <div className="flex flex-col gap-0.5">
              {COLOUR_MODES.map((mode) => {
                const active = colourMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setColourMode(mode.id)}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#35DFC0]/16 text-[#35DFC0]'
                        : 'text-[#D6E6EA] hover:bg-white/6'
                    }`}
                  >
                    <span className="font-medium">{mode.label}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
      </PopoverSurface>
    </motion.div>
  );
}
