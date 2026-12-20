import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Info, ShieldAlert, X } from 'lucide-react';
import { MOTION_EASE } from '../motion/motionTokens.js';
import { useReducedMotionPref } from './MotionPrimitives.jsx';

/**
 * Compact, purposeful footer for analytical and documentation workspaces
 * (Analytics, Strategy, Reports). Intentionally omitted from map-first
 * Overview/Explore canvases and Live Drive.
 */
export default function AppModuleFooter({
  dataStatusLabel = 'Demonstration mode · Preliminary assessment',
  moduleNote = 'Preliminary engineering screening — requires field verification before formal design approval.',
}) {
  const reducedMotion = useReducedMotionPref();
  const [infoOpen, setInfoOpen] = useState(false);

  return (
    <>
      <footer
        aria-label="SpeedTwin platform methodology and data attribution"
        className="mt-8 border-t border-[#393A3D] pt-4 pb-6 text-xs text-[#A1A5AC]"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display font-bold text-[#F5F5F3]">SpeedTwin</span>
            <span aria-hidden="true" className="text-[#484A4E]">
              ·
            </span>
            <span>{dataStatusLabel}</span>
            <span aria-hidden="true" className="hidden md:inline text-[#484A4E]">
              ·
            </span>
            <span className="text-[#797D84]">Map data © OpenStreetMap contributors</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              className="st-focus-ring inline-flex items-center gap-1.5 font-medium text-[#B8BBC0] transition-colors hover:text-[#C2F75B] cursor-pointer"
            >
              <Info className="h-3.5 w-3.5 text-[#C2F75B]" />
              <span>Methodology &amp; Data Limitations</span>
            </button>
          </div>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-[#797D84]">{moduleNote}</p>
      </footer>

      <AnimatePresence>
        {infoOpen && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setInfoOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#232426]/80 p-4"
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
              className="w-full max-w-lg rounded-2xl border border-[#484A4E] bg-[#2B2C2F] p-5 text-[#E3E4E5] shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#393A3D] pb-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#C2F75B] shrink-0" />
                  <h2 className="font-display text-base font-bold text-[#F5F5F3]">
                    Methodology &amp; Data Limitations
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setInfoOpen(false)}
                  aria-label="Close methodology details"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#484A4E] bg-[#232426] text-[#A1A5AC] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-3.5 space-y-3 text-sm leading-relaxed text-[#B8BBC0]">
                <p>
                  <strong className="font-semibold text-[#F5F5F3]">Road Geometry &amp; Context: </strong>
                  Corridor alignments (NH-332 and SH-58) and roadside landmarks are derived from
                  OpenStreetMap road centerlines segmented into uniform 100 m assessment intervals.
                </p>
                <p>
                  <strong className="font-semibold text-[#F5F5F3]">
                    Demonstration Screening Status:{' '}
                  </strong>
                  Risk categories, speed benchmarks, and hypothetical intervention scenarios shown
                  in demonstration mode are preliminary screening indicators—not statutory speed
                  orders, crash-rate forecasts, or field-certified engineering audits.
                </p>
                <p>
                  <strong className="font-semibold text-[#F5F5F3]">
                    Evidence Gaps &amp; Field Verification:{' '}
                  </strong>
                  Unassessed segments indicate missing survey or signage evidence rather than low
                  road risk. Field verification by qualified highway engineers is required prior to
                  regulatory or civil engineering implementation.
                </p>
              </div>

              <div className="mt-4 flex justify-end border-t border-[#393A3D] pt-3">
                <button
                  type="button"
                  onClick={() => setInfoOpen(false)}
                  className="rounded-xl bg-[#C2F75B] px-4 py-1.5 text-xs font-semibold text-[#151A0E] hover:bg-[#144B5B] cursor-pointer"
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
