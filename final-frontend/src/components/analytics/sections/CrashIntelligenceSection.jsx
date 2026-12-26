import React, { useEffect, useState } from 'react';
import { ShieldAlert, RefreshCw, Info } from 'lucide-react';
import { EXACT_EMPTY_MESSAGES } from '../../../adapters/analyticsAdapter.js';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { useAnalyticsStudio } from '../AnalyticsContext.jsx';
import { HangingDetailTab, LocateMapButton } from '../AnalyticsControls.jsx';

const GOVERNANCE_STREAMS = [
  {
    title: 'Authorised Historical Crashes',
    policy: 'Accepted source',
    tone: 'text-[#B83F59]',
    detail:
      'Verified police and transport-authority crash records matched cleanly to corridor geometry.',
  },
  {
    title: 'Live Traffic Incidents & Congestion',
    policy: 'Strictly separated',
    tone: 'text-[#B45309]',
    detail:
      'Real-time breakdowns or congestion alerts are operational telemetry and are never merged into historical crash totals.',
  },
  {
    title: 'Unverified Citizen Reports',
    policy: 'Strictly separated',
    tone: 'text-[#6E4458]',
    detail:
      'Crowd-submitted hazard notes require formal engineering verification before inclusion in safety registers.',
  },
  {
    title: 'Demonstration Simulations',
    policy: 'Never included',
    tone: 'text-[#D12E47]',
    detail:
      'Demo Drive runs and hypothetical scenario checks never populate historical crash intelligence views.',
  },
];

/**
 * Hand-illustrated archival safety ledger graphic — calm, dignified visual emblem
 * used when no authorised authority crash records have been imported yet.
 * Never renders fake accident pins, synthetic counts, or empty charts.
 */
function ArchivalSafetyLedgerSvg() {
  return (
    <svg
      width="176"
      height="136"
      viewBox="0 0 176 136"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Soft warm ivory archival folio ground shadow */}
      <ellipse cx="88" cy="122" rx="68" ry="7" fill="#E3A7AF" fillOpacity="0.24" />

      {/* Open leather-bound safety register */}
      <path
        d="M22 30C22 26.6 24.7 24 28 24H84C86.2 24 88 25.8 88 28V110C88 107.8 86.2 106 84 106H28C24.7 106 22 103.3 22 100V30Z"
        fill="#FFFDFB"
        stroke="#452637"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M154 30C154 26.6 151.3 24 148 24H92C89.8 24 88 25.8 88 28V110C88 107.8 89.8 106 92 106H148C151.3 106 154 103.3 154 100V30Z"
        fill="#FFF9F6"
        stroke="#452637"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Spine fold */}
      <line x1="88" y1="28" x2="88" y2="110" stroke="#B83F59" strokeWidth="1.4" />

      {/* Left page ruled ledger columns (unpopulated) */}
      <line x1="34" y1="40" x2="76" y2="40" stroke="#B83F59" strokeWidth="1.2" strokeOpacity="0.55" />
      <line x1="34" y1="52" x2="76" y2="52" stroke="#E3A7AF" strokeWidth="1" />
      <line x1="34" y1="64" x2="76" y2="64" stroke="#E3A7AF" strokeWidth="1" />
      <line x1="34" y1="76" x2="76" y2="76" stroke="#E3A7AF" strokeWidth="1" />
      <line x1="34" y1="88" x2="66" y2="88" stroke="#E3A7AF" strokeWidth="1" />
      <line x1="50" y1="40" x2="50" y2="94" stroke="#E3A7AF" strokeWidth="0.9" strokeDasharray="2 2" />

      {/* Right page formal header & archival seal */}
      <line x1="100" y1="40" x2="142" y2="40" stroke="#452637" strokeWidth="1.2" strokeOpacity="0.45" />
      <line x1="100" y1="52" x2="136" y2="52" stroke="#E3A7AF" strokeWidth="1" />
      <line x1="100" y1="64" x2="130" y2="64" stroke="#E3A7AF" strokeWidth="1" />

      {/* Champagne & strawberry wax verification seal */}
      <circle cx="126" cy="86" r="14" fill="#F5D9A6" stroke="#B83F59" strokeWidth="1.35" />
      <circle cx="126" cy="86" r="9.5" fill="none" stroke="#B83F59" strokeWidth="0.9" strokeDasharray="2 2" />
      <path
        d="M122.2 86.2L125 89L130.5 83"
        stroke="#452637"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Bookmark ribbon hanging from register spine */}
      <path
        d="M84 106V122L88 118.2L92 122V106"
        fill="#B83F59"
        stroke="#452637"
        strokeWidth="1"
        strokeLinejoin="round"
      />

      {/* Brass survey divider resting diagonally across upper-left corner */}
      <g opacity="0.92">
        <line x1="48" y1="16" x2="36" y2="50" stroke="#452637" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="48" y1="16" x2="60" y2="48" stroke="#452637" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="48" cy="16" r="3.4" fill="#F5D9A6" stroke="#452637" strokeWidth="1.2" />
        <path d="M40.5 36.5C45 38.5 51 38.5 55.5 36.5" stroke="#B83F59" strokeWidth="1.15" />
      </g>
    </svg>
  );
}

export default function CrashIntelligenceSection({ analytics }) {
  const { crashes, corridor, segments } = analytics;
  const backendLive = isBackendConfigured() && isValidMongoObjectId(corridor?.id);
  const { locateOnMap, openDetailPanel, detailPanel } = useAnalyticsStudio();
  const [liveRecords, setLiveRecords] = useState(null);
  const [phase2CrashIntel, setPhase2CrashIntel] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadCrashes = async () => {
    if (!backendLive) return;
    setLoading(true);
    setError(null);
    const [res, p2Res] = await Promise.all([
      speedtwinApi.crashes.list(corridor.id),
      speedtwinApi.v11Phase2.crashIntelligence(corridor.id),
    ]);
    setLoading(false);
    if (p2Res.ok && p2Res.data) {
      setPhase2CrashIntel(p2Res.data.intelligence || p2Res.data);
    }
    if (!res.ok) {
      setError(res.error || 'Failed to load authorised crash records from backend.');
      return;
    }
    const list = Array.isArray(res.data?.crashes)
      ? res.data.crashes
      : Array.isArray(res.data?.records)
        ? res.data.records
        : [];
    setLiveRecords(list);
  };

  useEffect(() => {
    setLiveRecords(null);
    setPhase2CrashIntel(null);
    setError(null);
    if (!backendLive) return undefined;
    let active = true;
    setLoading(true);
    Promise.all([
      speedtwinApi.crashes.list(corridor.id),
      speedtwinApi.v11Phase2.crashIntelligence(corridor.id),
    ]).then(([res, p2Res]) => {
      if (!active) return;
      setLoading(false);
      if (p2Res.ok && p2Res.data) {
        setPhase2CrashIntel(p2Res.data.intelligence || p2Res.data);
      }
      if (!res.ok) {
        setError(res.error || 'Failed to load authorised crash records from backend.');
        return;
      }
      const list = Array.isArray(res.data?.crashes)
        ? res.data.crashes
        : Array.isArray(res.data?.records)
          ? res.data.records
          : [];
      setLiveRecords(list);
    });
    return () => {
      active = false;
    };
  }, [backendLive, corridor?.id]);

  const effectiveRecords =
    backendLive && Array.isArray(liveRecords) ? liveRecords : crashes.records || [];
  const hasRecords = effectiveRecords.length > 0;

  const handleLocateCrashRecord = (rec) => {
    const matched = (segments || []).find(
      (s) => s.segmentCode === rec.segmentCode || s.id === String(rec.segmentId)
    );
    if (!matched) return;
    locateOnMap({
      segmentId: matched.id,
      visualMode: 'decision',
      title: `Crash Record · Seg ${matched.segmentNumber}`,
      contextNote: `${rec.crashDate ? String(rec.crashDate).slice(0, 10) : 'Recorded'} · ${rec.severity || 'UNKNOWN'}`,
    });
  };

  const openGovernancePanel = () => {
    openDetailPanel({
      id: 'crashes-governance-policy',
      eyebrow: 'Crash Intelligence · Governance',
      title: 'Evidentiary Governance & Data Separation',
      subtitle: 'How SpeedTwin protects historical crash registers from unverified feeds',
      tone: 'rose',
      content: (
        <div className="space-y-4">
          <div className="divide-y divide-[#E3A7AF]/55">
            {GOVERNANCE_STREAMS.map((item) => (
              <div key={item.title} className="py-3 first:pt-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#452637]">{item.title}</span>
                  <span className={`font-mono text-[11px] font-semibold ${item.tone}`}>
                    {item.policy}
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[#6E4458]">{item.detail}</p>
              </div>
            ))}
          </div>

          {phase2CrashIntel?.tierCounts && (
            <div className="border-t border-[#E3A7AF]/60 pt-3.5 text-[12.5px] text-[#452637] space-y-1.5">
              <div className="font-semibold text-[#B83F59]">
                V11 Phase 2 Four-Tier Classification (Live Backend)
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11.5px] tabular-nums">
                <div>Official Blackspots: {phase2CrashIntel.tierCounts.OFFICIALLY_DECLARED_BLACKSPOT ?? 0}</div>
                <div>Observed Clusters: {phase2CrashIntel.tierCounts.OBSERVED_CRASH_CLUSTER ?? 0}</div>
                <div>Model Risk Candidates: {phase2CrashIntel.tierCounts.MODEL_IDENTIFIED_RISK ?? 0}</div>
                <div>Insufficient Evidence: {phase2CrashIntel.tierCounts.INSUFFICIENT_EVIDENCE ?? 0}</div>
              </div>
              {phase2CrashIntel.morthContext?.note && (
                <p className="text-[11.5px] text-[#6E4458]">{phase2CrashIntel.morthContext.note}</p>
              )}
            </div>
          )}

          <div className="flex items-start gap-2 border-t border-[#E3A7AF]/60 pt-3.5 text-[12.5px] text-[#6E4458]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
            <div className="space-y-1">
              <p>
                <strong className="text-[#452637]">Methodological Note:</strong> Retrospective crash
                correspondence is supporting historical evidence only—it does not establish causal
                prediction.
              </p>
              <p className="flex items-center gap-1.5 text-[11.5px] text-[#8F6074]">
                <Info className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Up to {crashes.maxRecordsCap} authorised records are returned per corridor query.
                </span>
              </p>
            </div>
          </div>
        </div>
      ),
    });
  };

  return (
    <div className="space-y-8">
      {/* Unboxed Editorial Register Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E3A7AF]/65 pb-4">
        <div className="max-w-2xl">
          <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#B83F59]">
            Evidence-Based Historical Crash Intelligence
          </div>
          <h2 className="mt-1.5 font-editorial text-[26px] font-semibold leading-tight text-[#452637]">
            Authorised Crash Evidence Register ·{' '}
            <span className="font-sign tracking-wide text-[#B83F59]">{corridor.code}</span>
          </h2>
          <p className="mt-1 text-[13.5px] leading-relaxed text-[#6E4458]">
            {crashes.methodologicalNote}
          </p>
        </div>

        {backendLive && (
          <button
            type="button"
            onClick={loadCrashes}
            disabled={loading}
            className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-[9px] border border-[#D9A7B0] bg-[#FFFDFB] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing…' : 'Refresh Register'}</span>
          </button>
        )}
      </header>

      {error && (
        <div className="border-l-2 border-[#D12E47] bg-[#FFF1F2] px-4 py-2.5 text-[13px] text-[#D12E47]">
          {error}
        </div>
      )}

      {!hasRecords ? (
        /* Single Calm, Dignified Unboxed Archival Empty State */
        <section className="py-4">
          <div className="flex flex-col items-start gap-8 md:flex-row md:items-center">
            <ArchivalSafetyLedgerSvg />

            <div className="max-w-2xl space-y-3.5">
              <h3 className="font-editorial text-[23px] font-semibold leading-snug text-[#452637]">
                {EXACT_EMPTY_MESSAGES.CRASHES_UNAVAILABLE}
              </h3>

              <p className="text-[14px] leading-relaxed text-[#452637]">
                <strong>Absence of imported records does not indicate zero historical crashes.</strong>{' '}
                SpeedTwin strictly prohibits rendering illustrative accident pins, fabricated black
                spots, or estimated totals. Chronological severity breakdowns and segment-level
                correspondence activate automatically once verified police or authority records are
                ingested.
              </p>

              <div className="flex flex-wrap items-center gap-x-8 gap-y-2 border-t border-[#E3A7AF]/55 pt-3.5 text-[12.5px] text-[#6E4458] tabular-nums">
                <span>
                  Register status:{' '}
                  <strong className="text-[#452637]">
                    {backendLive
                      ? 'Connected · 0 authorised records imported'
                      : 'Awaiting authority dataset import'}
                  </strong>
                </span>
                <span>
                  Query cap:{' '}
                  <strong className="font-mono text-[#452637]">{crashes.maxRecordsCap}</strong>{' '}
                  records / corridor
                </span>
              </div>
            </div>
          </div>
        </section>
      ) : (
        /* Chronological Authorised Crash Evidence Ledger */
        <section className="space-y-3">
          <div className="text-[12.5px] text-[#6E4458] tabular-nums">
            <strong className="font-mono text-[#452637]">{effectiveRecords.length}</strong> verified
            records loaded (cap {crashes.maxRecordsCap} per corridor)
          </div>

          <div className="overflow-x-auto st-scroll-blossom">
            <table className="w-full min-w-[660px] border-collapse text-left text-[13.5px] tabular-nums">
              <thead>
                <tr className="border-b border-[#E3A7AF]/75 text-[11px] uppercase tracking-[0.07em] text-[#8F6074]">
                  <th className="py-2.5 pr-4 font-semibold">Date</th>
                  <th className="px-3 py-2.5 font-semibold">Segment</th>
                  <th className="px-3 py-2.5 font-semibold">Severity</th>
                  <th className="px-3 py-2.5 font-semibold">Lighting</th>
                  <th className="px-3 py-2.5 font-semibold">Source Authority</th>
                  <th className="pl-3 py-2.5 text-right font-semibold">Map</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3A7AF]/45">
                {effectiveRecords.slice(0, 50).map((rec, i) => {
                  const hasMatchedSeg = (segments || []).some(
                    (s) => s.segmentCode === rec.segmentCode || s.id === String(rec.segmentId)
                  );
                  return (
                    <tr key={rec._id || i} className="hover:bg-[#FFF5F2]/80">
                      <td className="py-2.5 pr-4 font-mono text-[#452637]">
                        {rec.crashDate ? String(rec.crashDate).slice(0, 10) : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-[#B83F59]">
                        {rec.segmentCode || 'Unmatched'}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-[#B45309]">
                        {rec.severity || 'UNKNOWN'}
                      </td>
                      <td className="px-3 py-2.5 text-[#6E4458]">
                        {rec.lightingCondition || 'UNKNOWN'}
                      </td>
                      <td className="px-3 py-2.5 text-[#6E4458]">
                        {rec.sourceTag || rec.provenanceStatus || 'AUTHORISED_IMPORT'}
                      </td>
                      <td className="pl-3 py-2.5 text-right">
                        {hasMatchedSeg ? (
                          <LocateMapButton
                            label="Locate"
                            compact
                            onClick={() => handleLocateCrashRecord(rec)}
                          />
                        ) : (
                          <span className="text-[11.5px] text-[#8F6074]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Hanging Engineering Tab for Evidentiary Governance */}
      <footer className="border-t border-[#E3A7AF]/65 pt-3">
        <div className="flex flex-wrap items-center gap-3">
          <HangingDetailTab
            title="Evidentiary Governance & Data Separation Policy"
            meta="4 stream rules"
            active={detailPanel?.id === 'crashes-governance-policy'}
            onClick={openGovernancePanel}
          />
        </div>
      </footer>
    </div>
  );
}
