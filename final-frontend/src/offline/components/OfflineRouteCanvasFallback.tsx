import React, { useMemo } from 'react';
import { OfflineHazardRecord } from '../offlineWarningEngine';

interface Props {
  geometryCoordinates: [number, number][];
  hazards: OfflineHazardRecord[];
  vehicleCoordinate: [number, number] | null;
  progressPct: number;
  originLabel: string;
  destinationLabel: string;
  isOffRoute?: boolean;
}

/**
 * Licence-Clean Zero-Tile Offline Vector Route Fallback Display
 *
 * Renders ONLY permitted downloaded route geometry (OSM ODbL 1.0) and saved local
 * hazard coordinates as crisp inline SVG — zero dependency on OSM raster tiles,
 * Esri/MapTiler satellite archives, or TomTom live traffic tiles.
 */
export const OfflineRouteCanvasFallback: React.FC<Props> = ({
  geometryCoordinates,
  hazards,
  vehicleCoordinate,
  progressPct,
  originLabel,
  destinationLabel,
  isOffRoute = false,
}) => {
  const projected = useMemo(() => {
    const coords = geometryCoordinates || [];
    if (coords.length < 2) return null;

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    const extend = (pt: [number, number]) => {
      if (pt[0] < minLon) minLon = pt[0];
      if (pt[0] > maxLon) maxLon = pt[0];
      if (pt[1] < minLat) minLat = pt[1];
      if (pt[1] > maxLat) maxLat = pt[1];
    };

    coords.forEach(extend);
    if (vehicleCoordinate) extend(vehicleCoordinate);

    const width = 640;
    const height = 260;
    const pad = 28;
    const spanLon = Math.max(0.002, maxLon - minLon);
    const spanLat = Math.max(0.002, maxLat - minLat);

    const toXY = (pt: [number, number]): [number, number] => {
      const x = pad + ((pt[0] - minLon) / spanLon) * (width - pad * 2);
      const y = height - pad - ((pt[1] - minLat) / spanLat) * (height - pad * 2);
      return [Number(x.toFixed(1)), Number(y.toFixed(1))];
    };

    const routePts = coords.map(toXY);
    const polyline = routePts.map((p) => `${p[0]},${p[1]}`).join(' ');
    const splitIdx = Math.max(1, Math.min(routePts.length, Math.round((progressPct / 100) * routePts.length)));
    const completedPolyline = routePts
      .slice(0, splitIdx)
      .map((p) => `${p[0]},${p[1]}`)
      .join(' ');

    const hazardPins = (hazards || [])
      .filter((h) => Array.isArray(h.coordinates) && h.coordinates.length >= 2)
      .map((h) => {
        const [x, y] = toXY(h.coordinates as [number, number]);
        return { ...h, x, y };
      });

    const vehicleXY = vehicleCoordinate ? toXY(vehicleCoordinate) : routePts[0];

    return {
      width,
      height,
      polyline,
      completedPolyline,
      startXY: routePts[0],
      endXY: routePts[routePts.length - 1],
      hazardPins,
      vehicleXY,
    };
  }, [geometryCoordinates, hazards, vehicleCoordinate, progressPct]);

  if (!projected) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-white/10 bg-[#052430] text-xs text-[#9CC2BD]">
        No saved offline route geometry loaded yet.
      </div>
    );
  }

  return (
    <div
      data-testid="offline-vector-route-map"
      className="relative overflow-hidden rounded-xl border border-[#5DF2BC]/25 bg-[#041F29]"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2 text-[11px] text-[#B8D8D4]">
        <span className="font-semibold text-[#5DF2BC]">
          Offline Vector Route Fallback (Zero External Basemap Tiles)
        </span>
        <span>© OpenStreetMap contributors (ODbL 1.0)</span>
      </div>

      <svg
        viewBox={`0 0 ${projected.width} ${projected.height}`}
        className="h-56 w-full select-none"
        role="img"
        aria-label={`Offline vector route from ${originLabel} to ${destinationLabel}`}
      >
        <defs>
          <pattern id="offline-grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(93,242,188,0.06)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={projected.width} height={projected.height} fill="url(#offline-grid)" />

        {/* Full saved route casing & core */}
        <polyline
          points={projected.polyline}
          fill="none"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points={projected.polyline}
          fill="none"
          stroke="#38BDF8"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Completed segment overlay */}
        {projected.completedPolyline && (
          <polyline
            points={projected.completedPolyline}
            fill="none"
            stroke="#5DF2BC"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Saved mapped hazards */}
        {projected.hazardPins.map((pin) => (
          <g key={pin.hazardId} transform={`translate(${pin.x}, ${pin.y})`}>
            <circle
              r="7"
              fill={pin.contextSeverity === 'HIGH' ? '#F97316' : '#FACC15'}
              fillOpacity="0.28"
            />
            <circle
              r="3.8"
              fill={pin.contextSeverity === 'HIGH' ? '#F97316' : '#FACC15'}
              stroke="#031B23"
              strokeWidth="1.2"
            />
          </g>
        ))}

        {/* Origin & Destination markers */}
        <circle cx={projected.startXY[0]} cy={projected.startXY[1]} r="6" fill="#22C55E" stroke="#031B23" strokeWidth="2" />
        <circle cx={projected.endXY[0]} cy={projected.endXY[1]} r="6" fill="#EF4444" stroke="#031B23" strokeWidth="2" />

        {/* Live / Simulated Vehicle Marker */}
        <g
          data-testid="offline-vehicle-marker"
          transform={`translate(${projected.vehicleXY[0]}, ${projected.vehicleXY[1]})`}
        >
          <circle
            r="12"
            fill={isOffRoute ? '#EF4444' : '#5DF2BC'}
            fillOpacity="0.26"
          />
          <circle
            r="6.5"
            fill={isOffRoute ? '#EF4444' : '#5DF2BC'}
            stroke="#031B23"
            strokeWidth="2"
          />
        </g>
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#031B23]/80 px-3 py-1.5 text-[11px] text-[#C5DFDC]">
        <span>Origin: {originLabel}</span>
        <span>Progress: {progressPct.toFixed(1)}%</span>
        <span>Destination: {destinationLabel}</span>
      </div>
    </div>
  );
};

export default OfflineRouteCanvasFallback;
