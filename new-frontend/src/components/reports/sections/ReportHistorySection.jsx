import React, { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  History,
  RotateCcw,
  FileDown,
  Trash2,
  Server,
  CheckCircle2,
  FolderOpen,
} from 'lucide-react';
import {
  buildReportDataContext,
  buildExportFilename,
  generateSegmentsCsv,
  generateCorridorGeoJson,
  triggerBlobDownload,
} from '../../../adapters/reportsAdapter.js';
import { generateReportPdf } from '../../../adapters/reportPdfGenerator.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { MOTION_EASE, MOTION_TRANSITION } from '../../../motion/motionTokens.js';
import AppModuleFooter from '../../AppModuleFooter.jsx';

export default function ReportHistorySection() {
  const reducedMotion = useReducedMotionPref();
  const reports = useAppStore((s) => s.reports);
  const strategy = useAppStore((s) => s.strategy);
  const reopenReportFromHistory = useAppStore((s) => s.reopenReportFromHistory);
  const removeReportHistoryEntry = useAppStore((s) => s.removeReportHistoryEntry);
  const clearReportHistory = useAppStore((s) => s.clearReportHistory);
  const addReportHistoryEntry = useAppStore((s) => s.addReportHistoryEntry);
  const setReportsTab = useAppStore((s) => s.setReportsTab);

  const [confirmClear, setConfirmClear] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const historyList = reports.localHistory || [];

  const handleGenerateAgain = useCallback(
    (entry) => {
      const snap = entry.configSnapshot || {};
      const ctx = buildReportDataContext({
        corridorId: entry.corridorId,
        reportType: entry.reportType === 'specialised' ? 'detailed' : entry.reportType,
        riskCategories: snap.riskCategories || [
          'PRIORITY_REVIEW',
          'VERIFY_FIRST',
          'MONITOR',
          'CANNOT_ASSESS',
        ],
        selectedSegmentIds: snap.selectedSegmentIds || [],
        strategyDrafts: strategy.draftInterventions,
        strategyBudgetINR: strategy.budget.budgetINR,
        strategyBackendOptimisation: strategy.budget.backendOptimisation,
        strategyResultStale: strategy.budget.resultStale,
      });

      const fmt = (entry.format || 'PDF').toUpperCase();
      let generatedFile = '';

      if (fmt === 'CSV') {
        const csv = generateSegmentsCsv({
          corridor: ctx.corridor,
          segments: ctx.includedSegments,
          columnIds: reports.csvColumns,
          mode: ctx.mode,
        });
        generatedFile = buildExportFilename({
          corridorCode: ctx.corridor.code,
          reportType: ctx.template.id,
          mode: ctx.mode,
          ext: 'csv',
        });
        triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), generatedFile);
      } else if (fmt === 'GEOJSON') {
        const fc = generateCorridorGeoJson({
          corridor: ctx.corridor,
          segments: ctx.includedSegments,
          mode: ctx.mode,
        });
        generatedFile = buildExportFilename({
          corridorCode: ctx.corridor.code,
          reportType: ctx.template.id,
          mode: ctx.mode,
          ext: 'geojson',
        });
        triggerBlobDownload(
          new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json;charset=utf-8' }),
          generatedFile
        );
      } else {
        const pdfConfig = {
          ...reports,
          title: entry.title,
          organisation: snap.organisation || '',
          sections: snap.sections || ctx.template.defaultSections,
          includeCharts: snap.includeCharts ?? true,
          includeGeoIllustrations: snap.includeGeoIllustrations ?? true,
          includeSegmentTables: snap.includeSegmentTables ?? true,
        };
        const { blob, filename } = generateReportPdf({
          reportContext: ctx,
          config: pdfConfig,
        });
        generatedFile = filename;
        if (blob) triggerBlobDownload(blob, filename);
      }

      addReportHistoryEntry({
        ...entry,
        id: `regen-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        filename: generatedFile,
        recordCount: ctx.includedSegments.length,
        generatedAt: new Date().toISOString(),
      });

      setStatusMessage(`Regenerated ${generatedFile} from current ${ctx.corridor.code} records.`);
    },
    [addReportHistoryEntry, reports, strategy]
  );

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header & Clear Local History Confirmation */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#393A3D] pb-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#C2F75B]">
              Local Browser Export Log
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F3]">
              Report History ({historyList.length})
            </h2>
            <p className="mt-1 text-xs text-[#B8BBC0]">
              Stores lightweight local report metadata in this browser only (no sensitive personal
              data or file blobs). Reopening a record regenerates the live preview from current
              corridor data.
            </p>
          </div>

          {historyList.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              {confirmClear ? (
                <>
                  <span className="text-xs text-[#FFE2B3]">Clear all local records?</span>
                  <button
                    type="button"
                    onClick={() => {
                      clearReportHistory();
                      setConfirmClear(false);
                      setStatusMessage('Cleared local browser report history.');
                    }}
                    className="st-interactive rounded-xl bg-[#FF5267] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#FF6B7D] cursor-pointer"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="st-interactive rounded-xl border border-[#484A4E] bg-[#2B2C2F] px-3 py-1.5 text-xs font-semibold text-[#E3E4E5] hover:bg-[#393A3D] cursor-pointer"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#484A4E] bg-[#2B2C2F] px-3.5 py-2 text-xs font-semibold text-[#E3E4E5] hover:border-[#FF5267]/50 hover:text-[#FFA3AE] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear local history</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Status Toast */}
        <AnimatePresence>
          {statusMessage && (
            <motion.div
              key="history-status-toast"
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.popover}
              className="rounded-xl border border-[#32D296]/40 bg-[#1C2D27] px-4 py-2.5 text-xs text-[#E3E4E5] flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4 text-[#32D296] shrink-0" />
              <span>{statusMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* History List or Empty State */}
        {historyList.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#484A4E] bg-[#232426] px-6 py-14 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#303925] text-[#C2F75B]">
              <History className="h-6 w-6" />
            </div>
            <h3 className="font-display text-lg font-bold text-[#F5F5F3]">
              No local reports generated yet
            </h3>
            <p className="mx-auto max-w-md text-xs leading-relaxed text-[#B8BBC0]">
              Download an A4 PDF, CSV, or GeoJSON from Report Studio or Data Exports to log its
              configuration here for quick reopening and regeneration.
            </p>
            <button
              type="button"
              onClick={() => setReportsTab('studio')}
              className="st-interactive mt-2 inline-flex items-center gap-2 rounded-xl bg-[#C2F75B] px-4 py-2 font-display text-xs font-extrabold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Open Report Studio</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <AnimatePresence initial={false}>
              {historyList.map((entry) => (
                <motion.div
                  key={entry.id}
                  layout={!reducedMotion}
                  initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -16 }}
                  transition={
                    reducedMotion
                      ? { duration: 0 }
                      : { duration: 0.24, ease: MOTION_EASE.gentle }
                  }
                  className="st-interactive-card rounded-2xl border border-[#393A3D] bg-[#2B2C2F] px-4 py-3.5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
                >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#303925] border border-[#C2F75B]/40 px-2 py-0.5 font-mono text-[10px] font-bold text-[#C2F75B]">
                      {entry.format || 'PDF'}
                    </span>
                    <span className="rounded-md bg-white/8 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      {entry.corridorCode}
                    </span>
                    <h3 className="truncate font-display text-sm font-bold text-[#F5F5F3]">
                      {entry.title}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#A1A5AC]">
                    <span>{entry.reportTypeLabel}</span>
                    <span>·</span>
                    <span className="font-mono">{entry.recordCount} segments</span>
                    <span>·</span>
                    <span className="uppercase text-[10px] text-[#FFE2B3]">
                      {entry.mode === 'backend' ? 'Verified' : 'Demonstration'}
                    </span>
                    <span>·</span>
                    <span className="font-mono">
                      {entry.generatedAt
                        ? new Date(entry.generatedAt).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => reopenReportFromHistory(entry)}
                    className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#C2F75B]/45 bg-[#303925] px-3 py-1.5 text-[11px] font-semibold text-[#C2F75B] hover:bg-[#3A462B] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reopen configuration</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGenerateAgain(entry)}
                    className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#484A4E] bg-[#232426] px-3 py-1.5 text-[11px] font-semibold text-[#F5F5F3] hover:bg-[#393A3D] cursor-pointer"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    <span>Generate again</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeReportHistoryEntry(entry.id)}
                    aria-label={`Remove ${entry.title} from local history`}
                    className="st-interactive rounded-xl border border-[#393A3D] bg-[#232426] p-1.5 text-[#A1A5AC] hover:border-[#FF5267]/50 hover:text-[#FFA3AE] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Explicit Separation from Organisation Audit Logs */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#232426] p-4 flex items-start gap-3">
          <Server className="h-4 w-4 text-[#C2F75B] shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed text-[#B8BBC0]">
            <strong className="text-[#F5F5F3]">Separate from Organisation Audit Trail:</strong> This
            list tracks reports generated locally in your browser session. Authorised
            organisation-wide audit logs require formal system access and are never fabricated in
            demonstration mode.
          </div>
        </div>

        <AppModuleFooter moduleContext="Reports · Export History" />
      </div>
    </div>
  );
}
