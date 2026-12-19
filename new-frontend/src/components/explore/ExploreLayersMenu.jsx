import React from 'react';
import {
  AlertOctagon,
  ShieldAlert,
  CheckCircle2,
  HelpCircle,
  GraduationCap,
  Cross,
  Footprints,
  Bus,
  GitFork,
  TrafficCone,
  Gauge,
  CornerUpRight,
  Activity,
  CircleDot,
  Siren,
  Minus,
} from 'lucide-react';
import { PopoverSurface } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';

const LAYER_GROUPS = [
  {
    title: 'Safety Assessment',
    items: [
      { key: 'priorityReview', label: 'Priority review', icon: AlertOctagon, color: '#FF4D61', supported: true },
      { key: 'verifyFirst', label: 'Verification required', icon: ShieldAlert, color: '#FFB547', supported: true },
      { key: 'monitor', label: 'Monitor', icon: CheckCircle2, color: '#35E5AA', supported: true },
      { key: 'unassessed', label: 'Unassessed', icon: HelpCircle, color: '#A3AAB8', supported: true },
    ],
  },
  {
    title: 'Infrastructure',
    items: [
      { key: 'schools', label: 'Schools', icon: GraduationCap, color: '#FFB547', supported: true },
      { key: 'hospitals', label: 'Hospitals', icon: Cross, color: '#FF4D61', supported: true },
      { key: 'pedestrianCrossings', label: 'Pedestrian crossings', icon: Footprints, color: '#CFE0E4', supported: true },
      { key: 'busStops', label: 'Bus stops', icon: Bus, color: '#5294FF', supported: true },
      { key: 'junctions', label: 'Junctions', icon: GitFork, color: '#35DFC0', supported: true },
      { key: 'trafficSignals', label: 'Traffic signals', icon: TrafficCone, color: '#7D959C', supported: false },
      { key: 'speedBreakers', label: 'Speed breakers', icon: Minus, color: '#7D959C', supported: false },
      { key: 'roundabouts', label: 'Roundabouts', icon: CircleDot, color: '#7D959C', supported: false },
    ],
  },
  {
    title: 'Road Intelligence',
    items: [
      { key: 'postedLimits', label: 'Existing speed limits', icon: Gauge, color: '#DCE9ED', supported: true },
      { key: 'preliminaryBenchmarks', label: 'Preliminary speed benchmarks', icon: Gauge, color: '#35DFC0', supported: true },
      { key: 'sharpCurves', label: 'Sharp curves (OSM geometry)', icon: CornerUpRight, color: '#FFB547', supported: true },
      { key: 'trafficConditions', label: 'Traffic conditions', icon: Activity, color: '#7D959C', supported: false },
      { key: 'reportedIncidents', label: 'Reported incidents', icon: Siren, color: '#7D959C', supported: false },
    ],
  },
];

export default function ExploreLayersMenu({ open, onClose }) {
  const layers = useAppStore((s) => s.explore.layers);
  const toggleLayer = useAppStore((s) => s.toggleExploreLayer);
  const setAllLayers = useAppStore((s) => s.setAllExploreLayers);
  const resetLayers = useAppStore((s) => s.resetExploreLayers);

  return (
    <PopoverSurface
      open={open}
      className="absolute right-11 top-12 z-40 max-h-[min(74vh,540px)] w-[min(312px,calc(100vw-68px))] overflow-y-auto st-scroll rounded-2xl border border-white/16 bg-[#06222C]/98 p-3.5 text-[#F4F8FA] shadow-[0_18px_48px_rgba(2,12,18,0.65)] backdrop-blur-md"
    >
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="font-display text-xs font-bold tracking-wide text-[#F4F8FA]">
          Geographical Intelligence Layers
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-semibold text-[#5DF2BC] hover:text-white cursor-pointer"
        >
          Done
        </button>
      </div>

      {/* Quick Actions: Show All / Clear Layers / Reset Defaults */}
      <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-[#031921] p-1">
        <button
          type="button"
          onClick={() => setAllLayers(true)}
          className="rounded-lg py-1 text-[11px] font-semibold text-[#CFE0E4] transition-colors hover:bg-white/8 hover:text-[#5DF2BC] cursor-pointer whitespace-nowrap"
        >
          Show All
        </button>
        <button
          type="button"
          onClick={() => setAllLayers(false)}
          className="rounded-lg py-1 text-[11px] font-semibold text-[#CFE0E4] transition-colors hover:bg-white/8 hover:text-white cursor-pointer whitespace-nowrap"
        >
          Clear Layers
        </button>
        <button
          type="button"
          onClick={resetLayers}
          className="rounded-lg py-1 text-[11px] font-semibold text-[#5DF2BC] transition-colors hover:bg-white/8 cursor-pointer whitespace-nowrap"
        >
          Reset Defaults
        </button>
      </div>

      <div className="space-y-3">
        {LAYER_GROUPS.map((group) => (
          <div key={group.title} className="border-t border-white/8 pt-2.5 first:border-t-0 first:pt-0">
            <div className="mb-1.5 text-[11px] font-semibold text-[#97B1B8]">{group.title}</div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const checked = Boolean(layers[item.key]);
                if (!item.supported) {
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs text-[#6F8B92]"
                      title="Dataset currently unavailable"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="shrink-0 text-[10px] font-medium text-[#7B969D]">
                        Unavailable
                      </span>
                    </div>
                  );
                }

                return (
                  <button
                    key={item.key}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => toggleLayer(item.key)}
                    className={`st-interactive flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      checked
                        ? 'bg-white/[0.06] text-[#F4F8FA]'
                        : 'text-[#9CB4BA] hover:bg-white/[0.04] hover:text-[#DCE9ED]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: item.color }} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={`flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        checked ? 'bg-[#35DFC0]' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`h-3 w-3 rounded-full bg-[#031B23] transition-transform duration-150 ${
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
      </div>

      <p className="mt-3 border-t border-white/8 pt-2.5 text-[11px] leading-relaxed text-[#87A1A8]">
        Speed limit &amp; benchmark tags appear at close corridor zoom (Z13.6+). Unavailable layers
        require external survey feeds and never display fabricated markers.
      </p>
    </PopoverSurface>
  );
}
