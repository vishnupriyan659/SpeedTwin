import React, { useEffect, useState } from 'react';
import { FileText, Download, ShieldAlert, History } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { corridorApi, auditApi } from '../api/client.js';

export default function ReportsAuditPage() {
  const { activeCorridorId, mapBundle } = useAppStore();
  const corridor = mapBundle?.corridor;
  const zones = mapBundle?.safetyZones || [];
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    auditApi
      .list(activeCorridorId ? { corridorId: activeCorridorId, limit: 80 } : { limit: 80 })
      .then((res) => setLogs(res.logs || []));
  }, [activeCorridorId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-xl p-4">
        <div>
          <h1 className="text-base font-bold text-slate-50 flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-400" />
            Engineering Reports, Geospatial Exports &amp; Immutable Audit Log
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Download verified PDF engineering screening reports, tabular CSV segment records, and
            GeoJSON layers directly from MongoDB state.
          </p>
        </div>

        {corridor && (
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={corridorApi.exportUrl(corridor._id, 'pdf')}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" /> PDF Engineering Report
            </a>
            <a
              href={corridorApi.exportUrl(corridor._id, 'csv')}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold border border-slate-700"
            >
              <Download className="w-3.5 h-3.5" /> CSV Segment Table
            </a>
            <a
              href={corridorApi.exportUrl(corridor._id, 'geojson')}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold border border-slate-700"
            >
              <Download className="w-3.5 h-3.5" /> GeoJSON Export
            </a>
          </div>
        )}
      </div>

      {/* Candidate Safety Zones & Engineering Checklists */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h2 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 text-amber-400" />
          Candidate IRC Safety-Review Zones &amp; Field Checklists ({zones.length})
        </h2>
        {zones.length === 0 ? (
          <p className="text-xs text-slate-400">No candidate safety zones flagged for this corridor.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {zones.map((z) => (
              <div
                key={z._id}
                className="rounded-lg bg-slate-950 border border-slate-800 p-3.5 text-xs space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-amber-300">{z.zoneCode}</span>
                  <span className="text-[11px] text-slate-400">
                    km {z.chainageStartKm}–{z.chainageEndKm} ({z.totalLengthMetres}m)
                  </span>
                </div>
                <div className="font-semibold text-slate-100">{z.name}</div>
                <div className="text-[11px] text-slate-400">
                  Candidate Benchmark: <strong>{z.candidateBenchmarkKmh} km/h</strong> ·{' '}
                  {(z.guidelineReferences || []).join('; ')}
                </div>
                <ul className="text-[11px] text-slate-300 list-disc pl-4 space-y-0.5">
                  {(z.engineeringChecklist || []).slice(0, 3).map((c, idx) => (
                    <li key={idx}>{c.item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Log */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h2 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
          <History className="w-4 h-4 text-cyan-400" />
          Immutable Pipeline &amp; Verification Audit Log ({logs.length})
        </h2>
        <div className="max-h-96 overflow-y-auto divide-y divide-slate-800/70">
          {logs.map((log) => (
            <div key={log._id} className="py-2.5 text-xs flex flex-wrap justify-between gap-2">
              <div>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 mr-2">
                  {log.eventType}
                </span>
                <span className="text-slate-200">{log.summary}</span>
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {log.actor} · {new Date(log.createdAt).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
