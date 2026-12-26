import React, { useMemo, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  RotateCcw,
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
import { previewDataAdapter } from '../../../adapters/previewDataAdapter.js';
import { isBackendConfigured } from '../../../services/speedtwinApiClient.js';
import { generateReportPdf } from '../../../adapters/reportPdfGenerator.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { MOTION_EASE, MOTION_TRANSITION } from '../../../motion/motionTokens.js';
import {
  HistoryEmptyFolderIllustration,
  MiniatureFileGlyph,
  DownloadTrayGlyph,
} from '../ReportsIllustrations.jsx';
import AppModuleFooter from '../../AppModuleFooter.jsx';

function formatDayGroupLabel(isoString) {
  if (!isoString) return 'Earlier';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfEntry = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfEntry) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatTimeLabel(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ReportHistorySection() {
  const reducedMotion = useReducedMotionPref();
  const reports = useAppStore((s) => s.reports);
  const strategy = useAppStore((s) => s.strategy);
  const mapBundle = useAppStore((s) => s.mapBundle);
  const reopenReportFromHistory = useAppStore((s) => s.reopenReportFromHistory);
  const removeReportHistoryEntry = useAppStore((s) => s.removeReportHistoryEntry);
  const clearReportHistory = useAppStore((s) => s.clearReportHistory);
  const addReportHistoryEntry = useAppStore((s) => s.addReportHistoryEntry);
  const setReportsTab = useAppStore((s) => s.setReportsTab);

  const [confirmClear, setConfirmClear] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const historyList = reports.localHistory || [];

  const groupedHistory = useMemo(() => {
    const groups = [];
    const byLabel = new Map();
    historyList.forEach((entry) => {
      const label = formatDayGroupLabel(entry.generatedAt);
      if (!byLabel.has(label)) {
        const g = { label, entries: [] };
        byLabel.set(label, g);
        groups.push(g);
      }
      byLabel.get(label).entries.push(entry);
    });
    return groups;
  }, [historyList]);

  const handleRegenerateFile = useCallback(
    async (entry) => {
      const snap = entry.configSnapshot || {};
      let resolvedBundle =
        mapBundle && mapBundle.corridor?.id === entry.corridorId ? mapBundle : null;
      if (!resolvedBundle && isBackendConfigured()) {
        try {
          resolvedBundle = await previewDataAdapter.fetchCorridorBundle(entry.corridorId);
        } catch (err) {
          setStatusMessage(
            `Unable to fetch live corridor bundle for ${entry.corridorCode}: ${err?.message || 'Backend unavailable'}`
          );
          return;
        }
      }
      const ctx = buildReportDataContext({
        corridorId: entry.corridorId,
        corridorBundle: resolvedBundle,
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
      <div className="mx-auto max-w-[1160px] space-y-6">
        {/* Clean Editorial Archive Header & Clear Confirmation */}
        <div className="flex flex-col gap-4 border-b border-[#E3A7AF]/65 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-serif text-[26px] font-semibold tracking-tight text-[#452637]">
              Document Archive ({historyList.length})
            </h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#6E4458]">
              Chronological log of engineering dossiers and datasets generated in this browser
              session. Reopen any configuration in Report Studio or regenerate a fresh file.
            </p>
          </div>

          {historyList.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              {confirmClear ? (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E3A7AF]/80 bg-[#FFF9F7] px-3 py-2">
                  <span className="text-[12px] font-semibold text-[#452637]">
                    Clear all {historyList.length} entries?
                  </span>
                  <button
                    type="button"
                    data-history-confirm-clear="true"
                    onClick={() => {
                      clearReportHistory();
                      setConfirmClear(false);
                      setStatusMessage('Cleared local browser document archive.');
                    }}
                    className="rounded-xl bg-[#B83F59] px-3 py-1.5 text-[12px] font-bold text-[#FFFDF9] hover:bg-[#9E324A] cursor-pointer"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFFEFD] px-3 py-1.5 text-[12px] font-semibold text-[#6E4458] hover:text-[#452637] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-history-clear-btn="true"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3A7AF]/75 bg-[#FFFEFD] px-3.5 py-2 text-[12px] font-semibold text-[#6E4458] hover:border-[#B83F59]/60 hover:text-[#B83F59] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear local history</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Feedback Toast */}
        <AnimatePresence>
          {statusMessage && (
            <motion.div
              key={statusMessage}
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.popover}
              className="flex items-center gap-2.5 rounded-2xl border border-[#D4A373]/60 bg-[#FFF9EC] px-4 py-3 text-[12.5px] font-medium text-[#452637]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0D9488]" />
              <span>{statusMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Handcrafted Empty State or Chronological Timeline */}
        {historyList.length === 0 ? (
          <div className="flex flex-col items-center rounded-3xl border border-dashed border-[#DFB6BC] bg-[#FFFEFD] px-6 py-14 text-center">
            <HistoryEmptyFolderIllustration className="h-28 w-36" />
            <h2 className="mt-4 font-serif text-[20px] font-semibold text-[#452637]">
              No local reports generated yet
            </h2>
            <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-[#6E4458]">
              Export an A4 PDF dossier, CSV dataset, or GeoJSON file from Report Studio or Data
              Exports to track and reopen its configuration here.
            </p>
            <button
              type="button"
              data-sparkle-variant="reports"
              onClick={() => setReportsTab('studio')}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#B83F59] px-5 py-2.5 text-[13px] font-bold text-[#FFFDF9] shadow-[0_8px_18px_rgba(184,63,89,0.2)] hover:bg-[#9E324A] cursor-pointer"
            >
              <FolderOpen className="h-4 w-4" />
              <span>Open Report Studio</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedHistory.map((group) => (
              <section key={group.label} className="space-y-3">
                {/* Date Separator */}
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#B83F59]">
                    {group.label}
                  </span>
                  <div className="h-px flex-1 bg-[#E3A7AF]/55" />
                </div>

                {/* Vertical Chronological Timeline */}
                <div className="relative pl-5 space-y-3 before:absolute before:left-[7px] before:top-3 before:bottom-3 before:w-px before:bg-[#E3A7AF]/65">
                  <AnimatePresence initial={false}>
                    {group.entries.map((entry) => (
                      <motion.article
                        key={entry.id}
                        layout={!reducedMotion}
                        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -16 }}
                        transition={
                          reducedMotion
                            ? { duration: 0 }
                            : { duration: 0.22, ease: MOTION_EASE.gentle }
                        }
                        className="relative flex flex-col gap-3 rounded-2xl border border-[#E3A7AF]/70 bg-[#FFFEFD] px-4 py-3.5 shadow-[0_6px_18px_rgba(69,38,55,0.04)] md:flex-row md:items-center md:justify-between"
                      >
                        {/* Timeline Node */}
                        <span
                          aria-hidden="true"
                          className="absolute -left-[18px] top-6 h-2.5 w-2.5 rounded-full border-2 border-[#B83F59] bg-[#FFFEFD]"
                        />

                        <div className="flex items-center gap-3.5 min-w-0">
                          <MiniatureFileGlyph
                            format={entry.format || 'PDF'}
                            className="h-10 w-8"
                          />
                          <div className="min-w-0">
                            <h3 className="truncate font-serif text-[15.5px] font-semibold text-[#452637]">
                              {entry.title}
                            </h3>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-[#6E4458] tabular-nums">
                              <span className="font-mono font-bold text-[#B83F59]">
                                {entry.corridorCode}
                              </span>
                              <span>·</span>
                              <span>{entry.reportTypeLabel}</span>
                              <span>·</span>
                              <span className="font-mono">{entry.recordCount} segments</span>
                              <span>·</span>
                              <span className="font-mono">{formatTimeLabel(entry.generatedAt)}</span>
                              <span>·</span>
                              <span className="font-semibold text-[#9A5209]">
                                {entry.mode === 'backend' ? 'Verified' : 'Demonstration'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-11 md:pl-0">
                          <button
                            type="button"
                            onClick={() => reopenReportFromHistory(entry)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#B83F59]/45 bg-[#FFF2EE] px-3 py-1.5 text-[12px] font-semibold text-[#B83F59] hover:bg-[#FFE4DE] cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Reopen in Studio</span>
                          </button>
                          <button
                            type="button"
                            data-sparkle-variant="reports"
                            onClick={() => handleRegenerateFile(entry)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3A7AF]/75 bg-[#FFFEFD] px-3 py-1.5 text-[12px] font-semibold text-[#452637] hover:border-[#B83F59]/60 cursor-pointer"
                          >
                            <DownloadTrayGlyph className="h-3.5 w-3.5 text-[#B83F59]" />
                            <span>Regenerate File</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeReportHistoryEntry(entry.id)}
                            aria-label={`Remove ${entry.title} from archive`}
                            className="rounded-xl border border-[#E3A7AF]/65 bg-[#FFFBF9] p-1.5 text-[#7A5365] hover:border-[#B83F59]/55 hover:text-[#B83F59] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </motion.article>
                    ))}
                  </AnimatePresence>
                </div>
              </section>
            ))}
          </div>
        )}

        {/* Quiet Separation from Organisation Audit Logs */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#E3A7AF]/60 bg-[#FFFBF9] px-4 py-3.5 text-[12px] leading-relaxed text-[#6E4458]">
          <Server className="mt-0.5 h-4 w-4 shrink-0 text-[#B83F59]" />
          <div>
            <strong className="text-[#452637]">Separate from Organisation Audit Trail:</strong> This
            archive records lightweight report metadata stored locally in your browser only.
            Organisation-wide compliance audit logs require formal system access and are never
            fabricated in demonstration mode.
          </div>
        </div>

        <AppModuleFooter moduleContext="Reports · Document Archive" />
      </div>
    </div>
  );
}
