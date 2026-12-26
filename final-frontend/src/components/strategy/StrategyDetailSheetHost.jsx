import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useStrategyStudio } from './StrategyContext.jsx';
import { CloseInstrumentButton } from './StrategyControls.jsx';

export default function StrategyDetailSheetHost() {
  const reducedMotion = useReducedMotionPref();
  const { detailPanel, closeDetailPanel, mapOpen } = useStrategyStudio();

  const widthClass = detailPanel?.wide ? 'w-[min(560px,calc(100vw-2rem))]' : 'w-[min(440px,calc(100vw-2rem))]';

  // Keep opposite the split map when the map is open on desktop
  const dockPositionClass = mapOpen
    ? 'left-4 md:left-[88px] right-auto'
    : 'right-4 md:right-7 left-auto';

  const toneHeader =
    detailPanel?.tone === 'warning'
      ? 'bg-[#FFF7E6] border-[#E8C47C]'
      : 'bg-[#FFF5F2] border-[#E3A7AF]/75';

  return (
    <AnimatePresence>
      {detailPanel && (
        <motion.aside
          key={detailPanel.id}
          role="dialog"
          aria-label={detailPanel.title || 'Strategy engineering details'}
          initial={reducedMotion ? false : { opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.985 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }
          }
          className={`fixed bottom-5 ${dockPositionClass} z-40 flex max-h-[min(78dvh,680px)] ${widthClass} flex-col overflow-hidden rounded-[20px] border border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] shadow-[0_24px_60px_rgba(69,38,55,0.22)]`}
        >
          {/* Suspended Sheet Header */}
          <div className={`flex items-start justify-between gap-3 border-b px-5 py-3.5 ${toneHeader}`}>
            <div className="min-w-0">
              {detailPanel.kicker && (
                <div className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#B83F59]">
                  {detailPanel.kicker}
                </div>
              )}
              <h3 className="mt-0.5 font-serif text-base font-semibold text-[#452637] leading-snug">
                {detailPanel.title}
              </h3>
              {detailPanel.subtitle && (
                <p className="mt-0.5 text-[11.5px] text-[#6E4458]">{detailPanel.subtitle}</p>
              )}
            </div>
            <CloseInstrumentButton onClick={closeDetailPanel} ariaLabel="Close detail sheet" />
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto st-scroll px-5 py-4 text-xs leading-relaxed">
            {typeof detailPanel.render === 'function' ? detailPanel.render() : detailPanel.content}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
