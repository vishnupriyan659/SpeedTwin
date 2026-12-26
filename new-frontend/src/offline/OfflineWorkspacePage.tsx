import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { OfflineRuralNavPanel } from './components/OfflineRuralNavPanel';

export default function OfflineWorkspacePage() {
  return (
    <div className="min-h-[100dvh] w-full bg-[#031B23] px-4 py-6 text-[#F5FAFA]">
      <div className="mx-auto mb-4 flex max-w-6xl items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#D6EEEB] hover:bg-white/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to SpeedTwin Dashboard
        </Link>
        <span className="text-[11px] text-[#8EB5B1]">
          SpeedTwin V11 Phase 4 · Offline Rural Navigation Preview
        </span>
      </div>
      <OfflineRuralNavPanel />
    </div>
  );
}
