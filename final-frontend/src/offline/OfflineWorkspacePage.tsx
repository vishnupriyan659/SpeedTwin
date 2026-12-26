import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { OfflineRuralNavPanel } from './components/OfflineRuralNavPanel';

export default function OfflineWorkspacePage() {
  return (
    <div className="min-h-[100dvh] w-full bg-[#FFF5F2] px-4 py-6 text-[#452637]">
      <div className="mx-auto mb-4 flex max-w-6xl items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-full border border-[#E3A7AF]/75 bg-[#FFF9F7] px-3.5 py-1.5 text-xs font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to SpeedTwin
        </Link>
        <span className="font-serif text-xs font-semibold text-[#6E4458]">
          Offline Rural Navigation Preview
        </span>
      </div>
      <OfflineRuralNavPanel />
    </div>
  );
}
