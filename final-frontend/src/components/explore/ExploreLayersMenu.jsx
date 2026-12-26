import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RotateCcw, Eye, EyeOff, Lock, X } from 'lucide-react';
import { DATA_PROVENANCE_MANIFEST } from '../../adapters/exploreNetworkAdapter.js';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';

const LAYER_GROUPS = [
  {
    title: 'Road safety tiers',
    items: [
      { key: 'priorityReview', label: 'Priority review', dot: '#FF4D61' },
      { key: 'verifyFirst', label: 'Verify first', dot: '#FFB547' },
      { key: 'monitor', label: 'Monitor', dot: '#35E5AA' },
      { key: 'unassessed', label: 'Unassessed', dot: '#A3AAB8' },
      { key: 'sharpCurves', label: 'Sharp highway bends', dot: '#E59A38' },
    ],
  },
  {
    title: 'Speed intelligence',
    items: [
      { key: 'postedLimits', label: 'Recorded posted limits', dot: '#35E5AA' },
      { key: 'preliminaryBenchmarks', label: 'Preliminary benchmarks', dot: '#B83F59' },
    ],
  },
  {
    title: 'Roadside landmarks',
    items: [
      { key: 'schools', label: 'Schools', dot: '#FFB547' },
      { key: 'hospitals', label: 'Hospitals', dot: '#FF4D61' },
      { key: 'junctions', label: 'Highway junctions', dot: '#E6C990' },
      { key: 'pedestrianCrossings', label: 'Pedestrian crossings', dot: '#6E4458' },
      { key: 'busStops', label: 'Bus stops', dot: '#452637' },
    ],
  },
];

export default function ExploreLayersMenu({ open, onClose }) {
  const reducedMotion = useReducedMotionPref();
  const layers = useAppStore((s) => s.explore.layers);
  const toggleLayer = useAppStore((s) => s.toggleExploreLayer);
  const setAllLayers = useAppStore((s) => s.setAllExploreLayers);
  const resetLayers = useAppStore((s) => s.resetExploreLayers);
  const [showUnavailable, setShowUnavailable] = useState(false);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="explore-layers-popover"
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
          transition={
            reducedMotion ? { duration: 0 } : { duration: 0.16, ease: MOTION_EASE.out }
          }
          role="dialog"
          aria-label="Map intelligence layers"
          className="w-[272px] max-h-[68dvh] overflow-y-auto st-scroll rounded-[14px] border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] shadow-[0_18px_42px_rgba(69,38,55,0.22)]"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#E3A7AF]/70 px-3.5 py-2.5">
            <span className="font-editorial text-[14.5px] font-medium text-[#452637]">
              Map layers
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setAllLayers(true)}
                title="Show all available layers"
                className="rounded-[6px] p-1 text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAllLayers(false)}
                title="Hide overlay layers"
                className="rounded-[6px] p-1 text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={resetLayers}
                title="Reset default layers"
                className="rounded-[6px] p-1 text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close layers menu"
                className="rounded-[6px] p-1 text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#E3A7AF]/55 px-3.5 py-2">
            {LAYER_GROUPS.map((group) => (
              <div key={group.title} className="py-2 first:pt-1">
                <div className="mb-1.5 text-[10.5px] font-semibold tracking-[0.03em] text-[#9A687A]">
                  {group.title}
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const checked = Boolean(layers[item.key]);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() => toggleLayer(item.key)}
                        className="flex w-full items-center justify-between gap-2 rounded-[7px] px-1.5 py-1 text-left text-[12px] hover:bg-[#FFE5E5]/80 cursor-pointer transition-colors"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: item.dot, opacity: checked ? 1 : 0.3 }}
                          />
                          <span className={checked ? 'font-medium text-[#452637]' : 'text-[#9A687A]'}>
                            {item.label}
                          </span>
                        </span>
                        <span
                          className={`flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                            checked ? 'bg-[#B83F59]' : 'bg-[#E5C9CE]'
                          }`}
                        >
                          <span
                            className={`h-3 w-3 rounded-full bg-[#FFF5F2] transition-transform ${
                              checked ? 'translate-x-3' : 'translate-x-0'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Discreet honest disclosure of unavailable external layers */}
            {Array.isArray(DATA_PROVENANCE_MANIFEST.unavailableModules) &&
              DATA_PROVENANCE_MANIFEST.unavailableModules.length > 0 && (
                <div className="pt-2 pb-1">
                  <button
                    type="button"
                    onClick={() => setShowUnavailable((v) => !v)}
                    className="flex w-full items-center justify-between text-[11px] font-medium text-[#9A687A] hover:text-[#6E4458] cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Lock className="h-3 w-3" />
                      <span>
                        Unavailable data layers ({DATA_PROVENANCE_MANIFEST.unavailableModules.length})
                      </span>
                    </span>
                    <span>{showUnavailable ? 'Hide' : 'View'}</span>
                  </button>
                  {showUnavailable && (
                    <div className="mt-2 space-y-1.5 text-[11px] text-[#6E4458]">
                      {DATA_PROVENANCE_MANIFEST.unavailableModules.map((item) => (
                        <div key={item.id} className="leading-snug">
                          <span className="font-medium text-[#452637]">{item.label}</span>
                          <span className="text-[#9A687A]"> — {item.reason}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
