import React from 'react';
import { Server, Database, Eye, PlayCircle, AlertCircle } from 'lucide-react';
import { PROVENANCE_META } from '../services/apiContracts.ts';

const ICONS = {
  CONNECTED_BACKEND: Server,
  CACHED_REAL: Database,
  UI_PREVIEW_DEMO: Eye,
  SIMULATED_JOURNEY: PlayCircle,
  DATA_UNAVAILABLE: AlertCircle,
};

const DARK_TONES = {
  emerald: 'border-[#5DF2BC]/35 bg-[#5DF2BC]/12 text-[#5DF2BC]',
  sky: 'border-[#38BDF8]/35 bg-[#38BDF8]/12 text-[#7DD3FC]',
  amber: 'border-[#FFB547]/35 bg-[#FFB547]/12 text-[#FFD18C]',
  violet: 'border-[#A78BFA]/35 bg-[#A78BFA]/12 text-[#DDD6FE]',
  slate: 'border-white/15 bg-white/8 text-[#9BB3B9]',
};

const LIGHT_TONES = {
  emerald: 'border-[#10B981]/35 bg-[#ECFDF5] text-[#047857]',
  sky: 'border-[#1A73E8]/35 bg-[#EBF3FE] text-[#1D4ED8]',
  amber: 'border-[#D97706]/35 bg-[#FFFBEB] text-[#9A6700]',
  violet: 'border-[#7C3AED]/35 bg-[#F5F3FF] text-[#6D28D9]',
  slate: 'border-[#64748B]/30 bg-[#F1F5F9] text-[#475569]',
};

/**
 * Compact, honest data provenance indicator distinguishing:
 * - Connected backend data
 * - Cached real data
 * - UI preview demonstration
 * - Simulated journey
 * - Data unavailable
 */
export default function DataProvenanceBadge({
  provenance = undefined,
  state = undefined,
  surface = 'dark', // 'dark' | 'light'
  compact = false,
  customLabel = null,
  className = '',
}) {
  const effectiveProvenance = provenance || state || 'UI_PREVIEW_DEMO';
  const meta = PROVENANCE_META[effectiveProvenance] || PROVENANCE_META.UI_PREVIEW_DEMO;
  const Icon = ICONS[meta.id] || Eye;
  const toneStyles = surface === 'light' ? LIGHT_TONES[meta.tone] : DARK_TONES[meta.tone];

  return (
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[10.5px] font-semibold tracking-wide whitespace-nowrap ${toneStyles} ${className}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{customLabel || (compact ? meta.shortLabel : meta.label)}</span>
    </span>
  );
}
