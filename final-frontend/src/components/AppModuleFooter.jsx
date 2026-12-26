import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Info, ShieldAlert, X } from 'lucide-react';
import { MOTION_EASE } from '../motion/motionTokens.js';
import { useReducedMotionPref } from './MotionPrimitives.jsx';

import { isBackendConfigured } from '../services/speedtwinApiClient.js';

/**
 * Compact, purposeful footer for analytical and documentation workspaces
 * (Analytics, Strategy, Reports). Intentionally omitted from map-first
 * Overview/Explore canvases and Live Drive.
 */
export default function AppModuleFooter({
  dataStatusLabel,
  moduleContext,
  moduleNote = 'Preliminary engineering screening — requires field verification before formal design approval.',
}) {
  const resolvedStatusLabel =
    dataStatusLabel ||
    (isBackendConfigured()
      ? `Connected backend${moduleContext ? ` · ${moduleContext}` : ''}`
      : `Demonstration mode · Preliminary assessment`);
  const reducedMotion = useReducedMotionPref();
  const [infoOpen, setInfoOpen] = useState(false);

  return (
    <>
      <footer
        aria-label="SpeedTwin platform methodology and data attribution"
        className="mt-8 border-t border-[#E3A7AF] pt-4 pb-16 text-xs text-[#6E4458]"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display font-bold text-[#452637]">SpeedTwin</span>
            <span aria-hidden="true" className="text-[#E3A7AF]">
              ·
            </span>
            <span>{resolvedStatusLabel}</span>
            <span aria-hidden="true" className="hidden md:inline text-[#E3A7AF]">
              ·
            </span>
            <span className="text-[#6E4458]/85">Map data © OpenStreetMap contributors</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              className="st-focus-ring inline-flex items-center gap-1.5 font-semibold text-[#452637] transition-colors hover:text-[#B83F59] cursor-pointer"
            >
              <Info className="h-3.5 w-3.5 text-[#B83F59]" />
              <span>Methodology &amp; Data Limitations</span>
            </button>
          </div>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-[#6E4458]/90">{moduleNote}</p>
      </footer>

      <AnimatePresence>
        {infoOpen && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setInfoOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#452637]/38 p-4"
          >
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.22, ease: MOTION_EASE.out }
              }
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="SpeedTwin methodology and data limitations"
              className="w-full max-w-lg rounded-[16px] border border-[#E3A7AF] bg-[#FFF5F2] p-5 text-[#452637] shadow-[0_22px_48px_rgba(69,38,55,0.24)]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#E3A7AF] pb-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#B83F59] shrink-0" />
                  <h2 className="font-display text-base font-bold text-[#452637]">
                    Methodology &amp; Data Limitations
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setInfoOpen(false)}
                  aria-label="Close methodology details"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:bg-[#FFB3B8] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-3.5 space-y-3 text-sm leading-relaxed text-[#6E4458]">
                <p>
                  <strong className="font-semibold text-[#452637]">Road Geometry &amp; Context: </strong>
                  Corridor alignments (NH-332 and SH-58) and roadside landmarks are derived from
                  OpenStreetMap road centerlines segmented into uniform 100 m assessment intervals.
                </p>
                <p>
                  <strong className="font-semibold text-[#452637]">
                    Demonstration Screening Status:{' '}
                  </strong>
                  Risk categories, speed benchmarks, and hypothetical intervention scenarios shown
                  in demonstration mode are preliminary screening indicators—not statutory speed
                  orders, crash-rate forecasts, or field-certified engineering audits.
                </p>
                <p>
                  <strong className="font-semibold text-[#452637]">
                    Evidence Gaps &amp; Field Verification:{' '}
                  </strong>
                  Unassessed segments indicate missing survey or signage evidence rather than low
                  road risk. Field verification by qualified highway engineers is required prior to
                  regulatory or civil engineering implementation.
                </p>
              </div>

              <div className="mt-4 flex justify-end border-t border-[#E3A7AF] pt-3">
                <button
                  type="button"
                  onClick={() => setInfoOpen(false)}
                  className="rounded-[9px] bg-[#B83F59] px-4 py-1.5 text-xs font-semibold text-[#FFF7F7] hover:bg-[#9E324A] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
