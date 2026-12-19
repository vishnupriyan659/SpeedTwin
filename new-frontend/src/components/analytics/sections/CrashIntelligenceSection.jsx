import React from 'react';
import { FileWarning, Info, ShieldAlert, Database } from 'lucide-react';
import { EXACT_EMPTY_MESSAGES } from '../../../adapters/analyticsAdapter.js';

export default function CrashIntelligenceSection({ analytics }) {
  const { crashes, corridor } = analytics;
  const hasRecords = Array.isArray(crashes.records) && crashes.records.length > 0;

  return (
    <div className="space-y-5">
      {/* Header & Strict Evidentiary Framing */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-[#5DF2BC] uppercase">
              <FileWarning className="h-4 w-4 text-[#FFB547]" />
              <span>Evidence-Based Historical Crash Intelligence</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5FAFA]">
              Authorised Crash Records · {corridor.code}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B7CCD1]">
              {crashes.methodologicalNote}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#03161D]/85 px-4 py-3 text-right tabular-nums">
            <div className="text-[10.5px] text-[#8FA8AE]">Authorised records loaded</div>
            <div className="mt-0.5 font-display text-2xl font-extrabold text-[#F5FAFA]">
              {crashes.records.length}
            </div>
            <div className="mt-0.5 text-[11px] text-[#8FA8AE]">
              Query limit: up to {crashes.maxRecordsCap} records
            </div>
          </div>
        </div>
      </section>

      {/* Honest Empty State — Exact Required Message, Zero Fake Pins */}
      {!hasRecords ? (
        <section className="rounded-2xl border border-white/12 bg-[#05202A]/90 p-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-[#03161D] text-[#9BB3B9]">
              <Database className="h-5 w-5" />
            </div>
            <div className="space-y-2">
              <h3 className="font-display text-base font-bold text-[#F5FAFA]">
                {EXACT_EMPTY_MESSAGES.CRASHES_UNAVAILABLE}
              </h3>
              <p className="max-w-2xl text-sm leading-relaxed text-[#B7CCD1]">
                SpeedTwin strictly prohibits rendering illustrative accident pins, fabricated black
                spots, or estimated crash counts. Geographical crash distribution, severity
                breakdowns, temporal trends, and flagged-segment correspondence appear only when
                authorised historical records are supplied by road safety authorities.
              </p>
              <div className="pt-1 text-xs text-[#8FA8AE]">
                Status: Additional historical crash records required (up to {crashes.maxRecordsCap}{' '}
                authorised records per corridor query).
              </div>
            </div>
          </div>

          {/* Data Separation Governance Matrix */}
          <div className="mt-6 grid grid-cols-1 gap-3 border-t border-white/8 pt-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: 'Authorised Historical Crashes',
                status: 'Accepted source (0 loaded)',
                detail:
                  'Verified police / transport authority crash records linked to corridor geometry.',
                tone: 'text-[#5DF2BC]',
              },
              {
                title: 'Live Traffic Incidents & Congestion',
                status: 'Strictly separated',
                detail:
                  'Operational congestion or breakdown alerts are never merged into historical crash totals.',
                tone: 'text-[#FFB547]',
              },
              {
                title: 'Unverified User Reports',
                status: 'Strictly separated',
                detail:
                  'Crowd-submitted hazard notes require formal audit before engineering inclusion.',
                tone: 'text-[#9BB3B9]',
              },
              {
                title: 'Demonstration Simulations',
                status: 'Never included',
                detail:
                  'Demo Drive runs and hypothetical scenarios never populate historical crash intelligence panels.',
                tone: 'text-[#FF6B7A]',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-white/8 bg-[#03161D]/70 p-3.5"
              >
                <div className="text-xs font-semibold text-[#F5FAFA]">{item.title}</div>
                <div className={`mt-1 text-[11px] font-semibold ${item.tone}`}>{item.status}</div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#8FA8AE]">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Methodological Disclaimer Footer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-[#03161D]/60 px-4 py-3 text-xs text-[#9BB3B9]">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFB547]" />
        <div className="space-y-0.5">
          <div>
            <strong className="text-[#E2EEF0]">Methodological Note:</strong> Retrospective crash
            correspondence on flagged segments is supporting historical evidence only—it does not
            prove causal prediction or guarantee future crash occurrence.
          </div>
          <div className="flex items-center gap-1.5 text-[#7D989F]">
            <Info className="h-3 w-3 shrink-0" />
            <span>
              Up to {crashes.maxRecordsCap} authorised crash records are displayed per corridor
              query; larger multi-year archives require full dataset export.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
