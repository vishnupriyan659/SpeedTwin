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
      { key: 'priorityReview', label: 'Priority review', icon: AlertOctagon, color: '#FF5267', supported: true },
      { key: 'verifyFirst', label: 'Verification required', icon: ShieldAlert, color: '#FFB547', supported: true },
      { key: 'monitor', label: 'Monitor', icon: CheckCircle2, color: '#32D296', supported: true },
      { key: 'unassessed', label: 'Unassessed', icon: HelpCircle, color: '#98A2B3', supported: true },
    ],
  },
  {
    title: 'Infrastructure',
    items: [
      { key: 'schools', label: 'Schools', icon: GraduationCap, color: '#FFB547', supported: true },
      { key: 'hospitals', label: 'Hospitals', icon: Cross, color: '#FF5267', supported: true },
      { key: 'pedestrianCrossings', label: 'Pedestrian crossings', icon: Footprints, color: '#E3E4E5', supported: true },
      { key: 'busStops', label: 'Bus stops', icon: Bus, color: '#60A5FA', supported: true },
      { key: 'junctions', label: 'Junctions', icon: GitFork, color: '#38BDF8', supported: true },
      { key: 'trafficSignals', label: 'Traffic signals', icon: TrafficCone, color: '#797D84', supported: false },
      { key: 'speedBreakers', label: 'Speed breakers', icon: Minus, color: '#797D84', supported: false },
      { key: 'roundabouts', label: 'Roundabouts', icon: CircleDot, color: '#797D84', supported: false },
    ],
  },
  {
    title: 'Road Intelligence',
    items: [
      { key: 'postedLimits', label: 'Existing speed limits', icon: Gauge, color: '#E3E4E5', supported: true },
      { key: 'preliminaryBenchmarks', label: 'Preliminary speed benchmarks', icon: Gauge, color: '#C2F75B', supported: true },
      { key: 'sharpCurves', label: 'Sharp curves (OSM geometry)', icon: CornerUpRight, color: '#FFB547', supported: true },
      { key: 'trafficConditions', label: 'Traffic conditions', icon: Activity, color: '#797D84', supported: false },
      { key: 'reportedIncidents', label: 'Reported incidents', icon: Siren, color: '#797D84', supported: false },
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
      className="absolute right-11 top-12 z-40 max-h-[min(74vh,540px)] w-[min(312px,calc(100vw-68px))] overflow-y-auto st-scroll rounded-2xl border border-[#484A4E] bg-[#2B2C2F] p-3.5 text-[#F5F5F3] shadow-[0_18px_48px_rgba(0,0,0,0.62)]"
    >
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="font-display text-xs font-bold tracking-wide text-[#F5F5F3]">
          Geographical Intelligence Layers
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-semibold text-[#C2F75B] hover:text-[#D0FF79] cursor-pointer"
        >
          Done
        </button>
      </div>

      {/* Quick Actions: Show All / Clear Layers / Reset Defaults */}
      <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-[#232426] p-1">
        <button
          type="button"
          onClick={() => setAllLayers(true)}
          className="rounded-lg py-1 text-[11px] font-semibold text-[#E3E4E5] transition-colors hover:bg-[#393A3D] hover:text-[#C2F75B] cursor-pointer whitespace-nowrap"
        >
          Show All
        </button>
        <button
          type="button"
          onClick={() => setAllLayers(false)}
          className="rounded-lg py-1 text-[11px] font-semibold text-[#E3E4E5] transition-colors hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer whitespace-nowrap"
        >
          Clear Layers
        </button>
        <button
          type="button"
          onClick={resetLayers}
          className="rounded-lg py-1 text-[11px] font-semibold text-[#C2F75B] transition-colors hover:bg-[#393A3D] cursor-pointer whitespace-nowrap"
        >
          Reset Defaults
        </button>
      </div>

      <div className="space-y-3">
        {LAYER_GROUPS.map((group) => (
          <div key={group.title} className="border-t border-[#393A3D] pt-2.5 first:border-t-0 first:pt-0">
            <div className="mb-1.5 text-[11px] font-semibold text-[#A1A5AC]">{group.title}</div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const checked = Boolean(layers[item.key]);
                if (!item.supported) {
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs text-[#797D84]"
                      title="Dataset currently unavailable"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="shrink-0 text-[10px] font-medium text-[#797D84]">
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
                        ? 'bg-[#323336] text-[#F5F5F3]'
                        : 'text-[#B8BBC0] hover:bg-[#323336] hover:text-[#F5F5F3]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: item.color }} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={`flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        checked ? 'bg-[#C2F75B]' : 'bg-[#484A4E]'
                      }`}
                    >
                      <span
                        className={`h-3 w-3 rounded-full bg-[#151A0E] transition-transform duration-150 ${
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

      <p className="mt-3 border-t border-[#393A3D] pt-2.5 text-[11px] leading-relaxed text-[#A1A5AC]">
        Speed limit &amp; benchmark tags appear at close corridor zoom (Z13.6+). Unavailable layers
        require external survey feeds and never display fabricated markers.
      </p>
    </PopoverSurface>
  );
}
