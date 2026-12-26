import React from 'react';
import { isBackendConfigured } from '../services/speedtwinApiClient.js';

const PROVENANCE_COPY = {
  CONNECTED_BACKEND: {
    label: 'Live data',
    detail: 'Connected to road safety database',
    accent: '#15805B',
  },
  UI_PREVIEW_DEMO: {
    label: 'Preview dataset',
    detail: 'Sample corridor data for review',
    accent: '#B83F59',
  },
  SIMULATED_SCENARIO: {
    label: 'Simulated scenario',
    detail: 'Hypothetical evaluation',
    accent: '#B66B00',
  },
  DRAFT_PLANNING: {
    label: 'Draft plan',
    detail: 'Unsaved local edits',
    accent: '#6E4458',
  },
};

export default function DataProvenanceBadge({
  state,
  compact = false,
  className = '',
}) {
  const effectiveState = state || (isBackendConfigured() ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO');
  const meta = PROVENANCE_COPY[effectiveState] || PROVENANCE_COPY.UI_PREVIEW_DEMO;

  return (
    <span
      title={meta.detail}
      className={`inline-flex items-center gap-1.5 font-mono text-[10.5px] font-medium text-[#6E4458] whitespace-nowrap ${className}`}
    >
      <span
        className="h-1.5 w-1.5 rounded-full shrink-0"
        style={{ backgroundColor: meta.accent }}
        aria-hidden="true"
      />
      <span>{compact ? meta.label : `${meta.label} · ${meta.detail}`}</span>
    </span>
  );
}
