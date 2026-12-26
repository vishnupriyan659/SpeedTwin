import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Info,
  ChevronRight,
  X,
  FlaskConical,
  AlertTriangle,
} from 'lucide-react';
import {
  SCIENTIFIC_VALIDATION_DOMAINS,
  buildValidationCsvTemplate,
} from '../../../services/previewFixtures.js';
import { triggerBlobDownload } from '../../../adapters/reportsAdapter.js';
import { isBackendConfigured, speedtwinApi } from '../../../services/speedtwinApiClient.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { MOTION_EASE } from '../../../motion/motionTokens.js';
import {
  ValidationDomainIllustration,
  DownloadTrayGlyph,
} from '../ReportsIllustrations.jsx';
import AppModuleFooter from '../../AppModuleFooter.jsx';

const BACKEND_TEMPLATE_KEY_MAP = {
  operating_speed_validation: 'speeds',
  gps_journey_validation: 'gps_journeys',
  gps_drive_telemetry: 'gps_journeys',
  road_geometry_validation: 'road_geometry',
  road_geometry_audit: 'road_geometry',
  signage_audit_validation: 'signs',
  traffic_sign_audit: 'signs',
  night_visibility_validation: 'night_visibility',
  historical_crash_validation: 'crashes',
  intervention_effectiveness_validation: 'intervention_outcomes',
};

const BACKEND_DOMAIN_KEY_MAP = {
  operating_speed: 'operatingSpeedPrediction',
  gps_validation: 'speedComplianceMonitoring',
  gps_drive_telemetry: 'speedComplianceMonitoring',
  road_geometry: 'roadDesignAudit',
  road_geometry_audit: 'roadDesignAudit',
  signage_validation: 'signAuditAi',
  traffic_sign_audit: 'signAuditAi',
  night_visibility: 'nightVisibilityAssessment',
  historical_crash_risk: 'riskRankingVsHistoricalCrashes',
  intervention_effectiveness: 'interventionEffectiveness',
};

function formatDomainStatusLabel(status) {
  if (!status || status === 'NOT_EVALUATED') return 'Not Evaluated';
  if (status === 'INSUFFICIENT_DATA') return 'Insufficient Data';
  return String(status).replace(/_/g, ' ');
}

export default function ScientificValidationSection({ reportContext }) {
  const reducedMotion = useReducedMotionPref();
  const backendLive = isBackendConfigured();
  const [downloadStatus, setDownloadStatus] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [liveReport, setLiveReport] = useState(null);
  const [phase5Dashboard, setPhase5Dashboard] = useState(null);
  const [selectedDomainId, setSelectedDomainId] = useState(null);

  useEffect(() => {
    if (!selectedDomainId) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedDomainId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedDomainId]);

  useEffect(() => {
    if (!backendLive) return undefined;
    let active = true;
    Promise.all([
      speedtwinApi.validation.comprehensive(reportContext?.corridor?.id),
      speedtwinApi.fieldValidation.dashboard(reportContext?.corridor?.id),
    ]).then(([res, p5Res]) => {
      if (!active) return;
      if (res.ok && res.data?.report) {
        setLiveReport(res.data.report);
      }
      if (p5Res.ok && p5Res.data) {
        setPhase5Dashboard(p5Res.data.dashboard || p5Res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [backendLive, reportContext?.corridor?.id]);

  const domainsToRender = SCIENTIFIC_VALIDATION_DOMAINS.map((d) => {
    const beKey = BACKEND_DOMAIN_KEY_MAP[d.id];
    const beDomain = liveReport?.domains?.[beKey];
    if (!beDomain) return d;
    return {
      ...d,
      status: beDomain.status || d.status,
      missingEvidence: beDomain.reason || d.missingEvidence,
      independentSamples:
        beDomain.genuineCrashRecordsCount ??
        beDomain.validRealGpsCheckpointTraversals ??
        beDomain.verifiedPostImplementationTrackers ??
        beDomain.realFieldSurveysCount ??
        beDomain.counts?.totalRealObservations ??
        d.independentSamples,
    };
  });

  const selectedDomain =
    domainsToRender.find((d) => d.id === selectedDomainId) || null;

  const evalCount = domainsToRender.filter(
    (d) => d.status && d.status !== 'NOT_EVALUATED' && d.status !== 'INSUFFICIENT_DATA'
  ).length;
  const totalSamples = domainsToRender.reduce(
    (acc, d) => acc + (Number(d.independentSamples) || 0),
    0
  );

  const handleDownloadTemplate = async (domain) => {
    setBusyId(domain.id);
    setDownloadStatus(null);
    try {
      if (backendLive) {
        const backendTplKey =
          BACKEND_TEMPLATE_KEY_MAP[domain.csvTemplateKey] || domain.csvTemplateKey;
        const res = await speedtwinApi.validation.downloadCsvTemplate(backendTplKey);
        if (res.ok && res.data) {
          const blob =
            res.data instanceof Blob
              ? res.data
              : new Blob([typeof res.data === 'string' ? res.data : JSON.stringify(res.data)], {
                  type: 'text/csv;charset=utf-8',
                });
          triggerBlobDownload(blob, domain.csvTemplateFilename);
          setDownloadStatus({
            type: 'ok',
            text: `Downloaded server CSV template: ${domain.csvTemplateFilename}`,
          });
          return;
        }
        setDownloadStatus({
          type: 'error',
          text:
            res.error ||
            `Failed to fetch ${domain.csvTemplateFilename} from configured backend.`,
        });
        return;
      }

      const csvContent = buildValidationCsvTemplate(domain);
      triggerBlobDownload(
        new Blob([csvContent], { type: 'text/csv;charset=utf-8' }),
        domain.csvTemplateFilename
      );
      setDownloadStatus({
        type: 'ok',
        text: `Downloaded RFC 4180 field-data CSV template: ${domain.csvTemplateFilename}`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadAllTemplates = async () => {
    setDownloadStatus(null);
    for (const domain of SCIENTIFIC_VALIDATION_DOMAINS) {
      await handleDownloadTemplate(domain);
      await new Promise((r) => setTimeout(r, 140));
    }
    if (!backendLive) {
      setDownloadStatus({
        type: 'ok',
        text: `Downloaded all ${SCIENTIFIC_VALIDATION_DOMAINS.length} empirical validation CSV templates.`,
      });
    }
  };

  return (
    <div className="relative h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1160px] space-y-6">
        {/* Clean Editorial Header + Single Download-All CTA */}
        <div className="flex flex-col gap-4 border-b border-[#E3A7AF]/65 pb-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-serif text-[26px] font-semibold tracking-tight text-[#452637]">
              Scientific Validation Register — {reportContext.corridor.code}
            </h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#6E4458]">
              Tracks independent empirical calibration across all 7 SpeedTwin V11 domains. Un-evaluated
              status indicates field observations have not yet been collected—never a failed model test.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6E4458] tabular-nums">
              <span>
                Evaluated:{' '}
                <strong className="font-mono text-[#452637]">
                  {evalCount} / {domainsToRender.length}
                </strong>{' '}
                domains
              </span>
              <span className="text-[#D4A373]">·</span>
              <span>
                Independent samples:{' '}
                <strong className="font-mono text-[#452637]">{totalSamples}</strong>
              </span>
              <span className="text-[#D4A373]">·</span>
              <span>
                Mode:{' '}
                <strong className="text-[#9A5209]">
                  {backendLive ? 'Connected Backend' : 'Demonstration Preview'}
                </strong>
              </span>
              {phase5Dashboard && (
                <>
                  <span className="text-[#D4A373]">·</span>
                  <a
                    href="/field-validation"
                    className="font-semibold text-[#B83F59] hover:underline"
                  >
                    Open Field Validation Studio ({phase5Dashboard.counts?.fieldObservations ?? 0} field obs.) →
                  </a>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            data-sparkle-variant="reports"
            onClick={handleDownloadAllTemplates}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#B83F59] px-4 py-2.5 text-[12.5px] font-bold text-[#FFFDF9] shadow-[0_8px_18px_rgba(184,63,89,0.2)] transition-all hover:bg-[#9E324A] shrink-0 cursor-pointer"
          >
            <DownloadTrayGlyph className="h-4 w-4" />
            <span>Download All 7 Templates</span>
          </button>
        </div>

        {/* Download Status Banner */}
        <AnimatePresence>
          {downloadStatus && (
            <motion.div
              key={downloadStatus.text}
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-[12.5px] font-medium ${
                downloadStatus.type === 'error'
                  ? 'border-[#E11D48]/40 bg-[#FFF1F3] text-[#B83F59]'
                  : 'border-[#D4A373]/60 bg-[#FFF9EC] text-[#452637]'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0D9488]" />
              <span>{downloadStatus.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Compact, Clean 7-Domain Scientific Validation Register */}
        <section className="overflow-hidden rounded-2xl border border-[#E3A7AF]/75 bg-[#FFFEFD] shadow-[0_8px_24px_rgba(69,38,55,0.05)]">
          <div className="divide-y divide-[#EFE3E6]">
            {domainsToRender.map((domain, idx) => {
              const isSelected = selectedDomainId === domain.id;
              const samples = Number(domain.independentSamples) || 0;
              return (
                <div
                  key={domain.id}
                  data-validation-domain={domain.id}
                  onClick={() => setSelectedDomainId(domain.id)}
                  className={`group flex flex-col gap-3 px-5 py-4 transition-colors cursor-pointer sm:flex-row sm:items-center sm:justify-between ${
                    isSelected ? 'bg-[#FFF0EC]' : 'hover:bg-[#FFF9F7]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <ValidationDomainIllustration domainId={domain.id} className="h-10 w-10" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono text-[#8E6576]">
                        <span className="font-bold text-[#B83F59]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span>·</span>
                        <span>{domain.modelVersion}</span>
                      </div>
                      <h2 className="mt-0.5 truncate font-serif text-[16px] font-semibold text-[#452637] group-hover:text-[#B83F59] transition-colors">
                        {domain.domainName}
                      </h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 sm:gap-6 shrink-0 pl-[54px] sm:pl-0">
                    {/* Honest Status (Distinct from failure) */}
                    <div className="text-left sm:text-right">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E6576]">
                        Status
                      </div>
                      <div className="font-mono text-[12px] font-bold text-[#9A5209]">
                        {formatDomainStatusLabel(domain.status)}
                      </div>
                    </div>

                    {/* Independent Sample Count */}
                    <div className="text-left sm:text-right min-w-[76px]">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E6576]">
                        Samples
                      </div>
                      <div className="font-mono text-[12.5px] font-bold text-[#452637] tabular-nums">
                        {samples} field
                      </div>
                    </div>

                    {/* Concise Readiness Indicator + Quick Template Action */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === domain.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownloadTemplate(domain);
                        }}
                        data-sparkle-variant="reports"
                        title={`Download ${domain.csvTemplateFilename}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3A7AF]/75 bg-[#FFFBF9] px-3 py-1.5 text-[11.5px] font-semibold text-[#452637] hover:border-[#B83F59]/60 hover:text-[#B83F59] cursor-pointer"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-[#B83F59]" />
                        <span>CSV</span>
                      </button>
                      <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#B83F59]">
                        <span className="hidden md:inline">Inspect</span>
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Restrained Governance Footer Note */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#E3A7AF]/60 bg-[#FFFBF9] px-4 py-3 text-[12px] leading-relaxed text-[#6E4458]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B83F59]" />
          <span>
            Each validation CSV template includes exact SpeedTwin V11 ingestion headers plus one
            clearly marked illustrative example row showing expected units and ISO-8601 timestamps.
          </span>
        </div>

        <AppModuleFooter moduleContext="Reports · Scientific Validation & Empirical Templates" />
      </div>

      {/* SEPARATE SPACIOUS RESEARCH DETAIL SHEET */}
      <AnimatePresence>
        {selectedDomain && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
            onClick={() => setSelectedDomainId(null)}
            className="fixed inset-0 z-50 flex justify-end bg-[#452637]/25 backdrop-blur-[2px]"
          >
            <motion.aside
              role="dialog"
              aria-label={`Research detail sheet for ${selectedDomain.domainName}`}
              data-validation-sheet="true"
              initial={reducedMotion ? false : { x: 440 }}
              animate={{ x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { x: 440 }}
              transition={{ duration: reducedMotion ? 0 : 0.24, ease: MOTION_EASE.gentle }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-[480px] flex-col border-l border-[#E3A7AF]/85 bg-[#FFFEFD] shadow-[-16px_0_48px_rgba(69,38,55,0.16)]"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-[#E3A7AF]/60 bg-[#FFF9F7] px-5 py-4 shrink-0">
                <div className="flex items-start gap-3">
                  <ValidationDomainIllustration
                    domainId={selectedDomain.id}
                    className="mt-0.5 h-10 w-10"
                  />
                  <div>
                    <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#B83F59]">
                      {selectedDomain.modelVersion} · {selectedDomain.status}
                    </div>
                    <h2 className="mt-0.5 font-serif text-[19px] font-semibold leading-snug text-[#452637]">
                      {selectedDomain.domainName}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDomainId(null)}
                  aria-label="Close research detail sheet"
                  className="rounded-lg p-1.5 text-[#6E4458] hover:bg-[#FFE8E5] hover:text-[#452637] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Scientific Brief */}
              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 text-[12.5px]">
                {/* Available Independent Evidence (Clean Zero-Sample Scale) */}
                <section className="rounded-xl border border-[#E3A7AF]/55 bg-[#FFFBF9] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E4458]">
                      Available Independent Evidence
                    </span>
                    <span className="font-mono text-[12px] font-bold text-[#9A5209]">
                      {formatDomainStatusLabel(selectedDomain.status)}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[24px] font-bold text-[#452637] tabular-nums">
                      {Number(selectedDomain.independentSamples) || 0}
                    </span>
                    <span className="text-[12px] text-[#6E4458]">
                      independent field observations recorded
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFE3E6]">
                    <div
                      className="h-full rounded-full bg-[#0D9488]"
                      style={{
                        width: `${Math.min(
                          100,
                          ((Number(selectedDomain.independentSamples) || 0) / 30) * 100
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11.5px] text-[#7A5365]">
                    Status reflects absence of field survey records—not an unsatisfactory test result.
                  </p>
                </section>

                {/* Methodology & Data Sources */}
                <section className="space-y-2">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#452637]">
                    <FlaskConical className="h-4 w-4 text-[#B83F59]" />
                    <span>Methodology &amp; Reference Sources</span>
                  </div>
                  <p className="leading-relaxed text-[#5C3A4C]">
                    Validates {selectedDomain.domainName.toLowerCase()} outputs generated by{' '}
                    <strong className="font-mono text-[#452637]">{selectedDomain.modelVersion}</strong>{' '}
                    strictly against independent field measurements collected outside the model input pipeline.
                  </p>
                  <div className="flex items-start gap-2 rounded-xl border border-[#E3A7AF]/45 bg-[#FFFBF9] px-3 py-2.5 text-[12px] text-[#6E4458]">
                    <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D9488]" />
                    <span>{selectedDomain.dataSources.join(' · ')}</span>
                  </div>
                </section>

                {/* Required Field Data & Missing Evidence */}
                <section className="space-y-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#B83F59] mb-1">
                      Required Field Data
                    </div>
                    <p className="leading-relaxed text-[#452637]">
                      {selectedDomain.requiredFieldData}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E5C596]/70 bg-[#FFF9EC] p-3.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9A5209] mb-1">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Missing Evidence</span>
                    </div>
                    <p className="leading-relaxed text-[#5C3A4C]">
                      {selectedDomain.missingEvidence}
                    </p>
                  </div>
                </section>

                {/* Applicable Statistical Results (Honest Un-evaluated State) */}
                <section className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#6E4458]">
                    Statistical Results &amp; Limitations
                  </div>
                  <div className="rounded-xl border border-dashed border-[#DFC4CA] bg-[#FFFBF9] p-3.5 text-[12px] leading-relaxed text-[#6E4458] space-y-1.5">
                    <div>
                      <strong className="text-[#452637]">MAE / RMSE / R² / Correlation:</strong>{' '}
                      Not evaluated — insufficient independent field samples.
                    </div>
                    <div>
                      <strong className="text-[#452637]">Scientific Limitation:</strong>{' '}
                      Synthetic accuracy percentages, interpolated R² scores, or unverified crash
                      reduction factors are never fabricated. Evidence completeness is never
                      substituted for statistical accuracy.
                    </div>
                  </div>
                </section>

                {/* CSV Ingestion Schema */}
                <section className="space-y-2 border-t border-[#E3A7AF]/45 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E4458]">
                      CSV Ingestion Fields ({selectedDomain.csvHeaders.length})
                    </span>
                    <span className="font-mono text-[10.5px] text-[#8E6576]">
                      {selectedDomain.csvTemplateFilename}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#E3A7AF]/50 bg-[#FFFBF9] p-3 font-mono text-[11px] leading-relaxed text-[#452637] break-words">
                    {selectedDomain.csvHeaders.join(', ')}
                  </div>
                </section>
              </div>

              {/* Action Footer */}
              <div className="border-t border-[#E3A7AF]/60 bg-[#FFF9F7] px-5 py-3.5 shrink-0">
                <button
                  type="button"
                  disabled={busyId === selectedDomain.id}
                  onClick={() => handleDownloadTemplate(selectedDomain)}
                  data-sparkle-variant="reports"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#B83F59] px-4 py-2.5 text-[12.5px] font-bold text-[#FFFDF9] hover:bg-[#9E324A] disabled:opacity-45 cursor-pointer"
                >
                  <DownloadTrayGlyph className="h-4 w-4" />
                  <span>
                    {busyId === selectedDomain.id
                      ? 'Preparing CSV Template…'
                      : `Download ${selectedDomain.csvTemplateFilename}`}
                  </span>
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
