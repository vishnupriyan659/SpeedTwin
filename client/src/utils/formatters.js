export const DECISION_META = {
  PRIORITY_REVIEW: {
    label: 'Priority Review',
    color: '#ef4444',
    bgClass: 'bg-red-500/15 text-red-300 border-red-500/40',
    dotClass: 'bg-red-500'
  },
  VERIFY_FIRST: {
    label: 'Verify First',
    color: '#f59e0b',
    bgClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    dotClass: 'bg-amber-500'
  },
  MONITOR: {
    label: 'Monitor',
    color: '#10b981',
    bgClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    dotClass: 'bg-emerald-500'
  },
  CANNOT_ASSESS: {
    label: 'Cannot Assess',
    color: '#64748b',
    bgClass: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
    dotClass: 'bg-slate-400'
  }
};

export const PROVENANCE_META = {
  REAL_DATA: {
    label: 'Real Data',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
  },
  CACHED_REAL_DATA: {
    label: 'Cached Real OSM',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
  },
  ESTIMATED: {
    label: 'Model Estimated',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40'
  },
  SYNTHETIC_DEMO: {
    label: 'SYNTHETIC DEMO MODE',
    badgeClass: 'bg-purple-500/25 text-purple-200 border-purple-400/60'
  }
};

export const TIER_LABELS = {
  0: 'Tier 0 · Open Geospatial',
  1: 'Tier 1 · Enhanced Evidence',
  2: 'Tier 2 · Observed Mobility'
};

export function formatINR(amount) {
  if (amount == null || Number.isNaN(Number(amount))) return '₹0';
  return `₹${Number(amount).toLocaleString('en-IN')}`;
}

export function formatContextLabel(ctx = '') {
  return String(ctx)
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function scoreColor(score) {
  if (score == null) return '#64748b';
  if (score >= 58) return '#ef4444';
  if (score >= 40) return '#f59e0b';
  if (score >= 22) return '#38bdf8';
  return '#10b981';
}
