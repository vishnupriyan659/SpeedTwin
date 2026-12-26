import React from 'react';
import { Gauge, Route, Radar, Signpost, Moon } from 'lucide-react';

export default function CategoryIcon({ categoryId, className = 'h-3.5 w-3.5' }) {
  switch (categoryId) {
    case 'SPEED_MANAGEMENT':
      return <Gauge className={className} />;
    case 'ROAD_DESIGN':
      return <Route className={className} />;
    case 'LOW_COST_ENFORCEMENT':
      return <Radar className={className} />;
    case 'SIGNAGE':
      return <Signpost className={className} />;
    case 'NIGHT_VISIBILITY':
      return <Moon className={className} />;
    default:
      return <Gauge className={className} />;
  }
}
