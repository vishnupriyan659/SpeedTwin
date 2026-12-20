import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Play, Pause, SkipForward, Navigation } from 'lucide-react';
import { buildLiveDriveRoute, RISK_TIERS } from '../engine/liveDriveRoute.js';
import { LiveDriveEngine } from '../engine/LiveDriveEngine.js';

/**
 * Optional secondary 3D First-Person Simulator preserved per Phase 1 brief.
 * Map-based MapLibre GPS Navigation is the primary default Live Drive interface.
 */
export default function LiveDrive3DSimulator({ bundle, onBackToNavMap }) {
  const mountRef = useRef(null);
  const engineRef = useRef(null);
  const route = useMemo(() => buildLiveDriveRoute(bundle), [bundle]);
  const [playing, setPlaying] = useState(true);
  const [telemetry, setTelemetry] = useState(null);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new LiveDriveEngine(mountRef.current, {
      onTelemetry: (d) => setTelemetry(d),
    });
    engineRef.current = engine;
    if (route) engine.loadRoute(route);
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [route]);

  useEffect(() => {
    engineRef.current?.setPlaying(playing);
  }, [playing]);

  const seg = telemetry?.currentSegment;
  const tier = seg?.tier || RISK_TIERS.green;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#171819]">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      <div className="pointer-events-auto absolute left-3 top-3 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={onBackToNavMap}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#484A4E] bg-[#232426] px-3 text-xs font-bold text-[#F5F5F3] shadow-lg hover:bg-[#323336] hover:border-[#C2F75B] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-[#C2F75B]" />
          <span>Back to GPS Navigation</span>
        </button>
        <span className="rounded-xl border border-[#FFB547]/45 bg-[#2E281C] px-2.5 py-1.5 text-[11px] font-bold tracking-wide text-[#FFB547]">
          OPTIONAL 3D SIMULATOR · DEMO ONLY
        </span>
      </div>

      <div className="pointer-events-auto absolute bottom-4 left-1/2 z-20 -translate-x-1/2 flex items-center gap-3 rounded-2xl border border-[#484A4E] bg-[#232426] px-4 py-2 text-xs text-[#F5F5F3] shadow-2xl">
        <Navigation className="h-4 w-4 text-[#C2F75B]" />
        <span className="font-bold tabular-nums">{telemetry?.currentSpeedKmh ?? 0} km/h (SIM)</span>
        <span className="text-[#484A4E]">·</span>
        <span style={{ color: tier.textColor }} className="font-semibold">
          Advisory {seg?.recommendedSpeedKmh ?? '--'} km/h
        </span>
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? 'Pause 3D simulator' : 'Resume 3D simulator'}
          className="ml-1 flex h-8 w-8 items-center justify-center rounded-xl bg-[#323336] hover:bg-[#393A3D] text-[#C2F75B] cursor-pointer"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => engineRef.current?.jumpToNextHazard()}
          aria-label="Next 3D landmark"
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#323336] hover:bg-[#393A3D] text-[#E3E4E5] cursor-pointer"
        >
          <SkipForward className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
