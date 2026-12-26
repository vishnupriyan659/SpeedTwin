import React from 'react';
import { RotateCcw, RotateCw, Compass } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';

/**
 * Streamlined Essential Map Controls (Pastel Editorial)
 *
 * - Native lightweight buttons with CSS .st-interactive feedback (zero Framer Motion overhead)
 * - Immediate camera command dispatch on click (zero animation delay)
 * - Contextual 3D Rotate Left / Rotate Right / Reset North controls in 3D mode
 * - Fit Route resets corridor camera cleanly inside the unobstructed safe viewport
 */
export default function MapControls({ inline = true }) {
  const mapMode = useAppStore((s) => s.mapMode);
  const triggerCameraCommand = useAppStore((s) => s.triggerCameraCommand);
  const deselectSegment = useAppStore((s) => s.deselectSegment);

  const is3D = mapMode === '3d';

  const btnBase =
    'group st-interactive st-focus-ring flex h-8 items-center justify-center rounded-[7px] text-[#452637] hover:bg-[#FFB3B8] hover:text-[#452637] cursor-pointer';

  return (
    <div
      role="toolbar"
      aria-label="Map navigation controls"
      className={`flex items-center ${
        inline
          ? 'gap-0.5'
          : 'flex-col gap-1 rounded-[11px] border border-[#E3A7AF] bg-[#FFD5D5] p-1 shadow-[0_10px_24px_rgba(69,38,55,0.16)]'
      }`}
    >
      {/* Zoom In */}
      <button
        type="button"
        data-sparkle-variant="zoom-in"
        onClick={() => triggerCameraCommand('zoomIn')}
        aria-label="Zoom in"
        title="Zoom in"
        className={`${btnBase} w-8`}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="overflow-visible">
          <path
            d="M3.2 4.8V3.2H4.8M11.2 3.2H12.8V4.8M12.8 11.2V12.8H11.2M4.8 12.8H3.2V11.2"
            stroke="#B83F59"
            strokeWidth="1.05"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="opacity-0 origin-center transition-[opacity,transform] duration-150 group-hover:opacity-85 group-hover:scale-115"
          />
          <path
            d="M8 4V12M4 8H12"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            className="transition-transform duration-150 origin-center group-hover:scale-110"
          />
        </svg>
      </button>

      {/* Zoom Out */}
      <button
        type="button"
        data-sparkle-variant="zoom-out"
        onClick={() => triggerCameraCommand('zoomOut')}
        aria-label="Zoom out"
        title="Zoom out"
        className={`${btnBase} w-8`}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="overflow-visible">
          <path
            d="M3 8L4.6 6.7M3 8L4.6 9.3M13 8L11.4 6.7M13 8L11.4 9.3"
            stroke="#B83F59"
            strokeWidth="1.05"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="opacity-0 origin-center transition-[opacity,transform] duration-150 group-hover:opacity-85 group-hover:scale-90"
          />
          <path
            d="M4.2 8H11.8"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            className="transition-transform duration-150 origin-center group-hover:scale-x-90"
          />
        </svg>
      </button>

      {/* Contextual 3D Orbit & North Controls */}
      {is3D && (
        <>
          {inline && <div className="mx-0.5 h-4 w-px bg-[#E3A7AF]" />}
          <button
            type="button"
            data-sparkle-variant="mode-3d"
            onClick={() => triggerCameraCommand('rotateLeft')}
            aria-label="Rotate 3D view left"
            title="Rotate 3D view left"
            className={`${btnBase} w-8`}
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#B83F59]" />
          </button>
          <button
            type="button"
            data-sparkle-variant="mode-3d"
            onClick={() => triggerCameraCommand('rotateRight')}
            aria-label="Rotate 3D view right"
            title="Rotate 3D view right"
            className={`${btnBase} w-8`}
          >
            <RotateCw className="h-3.5 w-3.5 text-[#B83F59]" />
          </button>
          <button
            type="button"
            data-sparkle-variant="explore"
            onClick={() => triggerCameraCommand('resetNorth')}
            aria-label="Reset 3D orientation to north"
            title="Reset orientation"
            className={`${btnBase} w-8`}
          >
            <Compass className="h-3.5 w-3.5 text-[#452637] st-icon-compass-needle" />
          </button>
        </>
      )}

      {inline && <div className="mx-0.5 h-4 w-px bg-[#E3A7AF]" />}

      {/* Fit Route */}
      <button
        type="button"
        data-sparkle-variant="fit-route"
        onClick={() => {
          deselectSegment();
          triggerCameraCommand('fitCorridor');
        }}
        aria-label="Fit entire highway route"
        title="Fit route"
        className={`${btnBase} gap-1.5 px-2 text-[11.5px] font-semibold whitespace-nowrap`}
      >
        <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true" className="shrink-0 overflow-visible">
          <path
            d="M2 5V2.4H4.6"
            stroke="#B83F59"
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-[1.15px] group-hover:translate-y-[1.15px]"
          />
          <path
            d="M10.4 2.4H13V5"
            stroke="#B83F59"
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-x-[1.15px] group-hover:translate-y-[1.15px]"
          />
          <path
            d="M13 10V12.6H10.4"
            stroke="#B83F59"
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-x-[1.15px] group-hover:-translate-y-[1.15px]"
          />
          <path
            d="M4.6 12.6H2V10"
            stroke="#B83F59"
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-[1.15px] group-hover:-translate-y-[1.15px]"
          />
          <path
            d="M5.2 9.6C5.6 7.5 8.8 7.5 9.8 5.4"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
          />
        </svg>
        {inline && <span className="hidden xl:inline">Fit route</span>}
      </button>
    </div>
  );
}
