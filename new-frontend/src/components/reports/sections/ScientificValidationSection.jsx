import React, { useEffect, useState } from 'react';
import {
  FlaskConical,
  Download,
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Info,
} from 'lucide-react';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import {
  SCIENTIFIC_VALIDATION_DOMAINS,
  buildValidationCsvTemplate,
} from '../../../services/previewFixtures.js';
import { triggerBlobDownload } from '../../../adapters/reportsAdapter.js';
import { isBackendConfigured, speedtwinApi } from '../../../services/speedtwinApiClient.js';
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

export default function ScientificValidationSection({ reportContext }) {
  const backendLive = isBackendConfigured();
  const [downloadStatus, setDownloadStatus] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [liveReport, setLiveReport] = useState(null);

  useEffect(() => {
    if (!backendLive) return;
    let active = true;
    speedtwinApi.validation.comprehensive(reportContext?.corridor?.id).then((res) => {
      if (active && res.ok && res.data?.report) {
        setLiveReport(res.data.report);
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

  const handleDownloadTemplate = async (domain) => {
    setBusyId(domain.id);
    setDownloadStatus(null);
    try {
      if (backendLive) {
        const backendTplKey = BACKEND_TEMPLATE_KEY_MAP[domain.csvTemplateKey] || domain.csvTemplateKey;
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
        // Strict transparency: do not silently fall back on configured backend failure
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
      // Small delay so browsers do not throttle consecutive downloads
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
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header & Honest Scientific Status Banner */}
        <section className="rounded-2xl border border-white/10 bg-[#05202A]/95 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5DF2BC]">
                <FlaskConical className="h-4 w-4" />
                <span>Scientific Validation &amp; Field Calibration Governance</span>
                <DataProvenanceBadge
                  state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                  compact
                />
              </div>
              <h2 className="mt-1 font-display text-xl font-extrabold text-[#F5FAFA]">
                7 Empirical Validation Domains · {reportContext.corridor.code} &amp; System-Wide
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#B7CCD1]">
                Tracks independent real-world validation across every SpeedTwin V10 module. No
                synthetic accuracy scores, fabricated R² values, or unverified crash-reduction
                percentages are ever reported.
              </p>
            </div>

            <button
              type="button"
              onClick={handleDownloadAllTemplates}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl bg-[#35DFC0] px-4 py-2 font-display text-xs font-bold text-[#031B23] hover:bg-[#5DF2BC] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download All 7 CSV Templates</span>
            </button>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-[#FFB547]/35 bg-[#FFB547]/[0.08] px-4 py-3 text-xs text-[#FFE2B3]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
            <div>
              {(() => {
                const evalCount = domainsToRender.filter(
                  (d) => d.status && d.status !== 'NOT_EVALUATED' && d.status !== 'INSUFFICIENT_DATA'
                ).length;
                const totalSamples = domainsToRender.reduce(
                  (acc, d) => acc + (Number(d.independentSamples) || 0),
                  0
                );
                return (
                  <>
                    <strong className="font-bold text-white">
                      Current Validation Status: {evalCount} / {domainsToRender.length} Domains Evaluated (
                      {evalCount === 0 ? 'NOT_EVALUATED' : 'PARTIAL'}):
                    </strong>{' '}
                    Currently tracking <strong>{totalSamples} independent field samples</strong> across the 7
                    validation domains. Download the structured CSV templates to collect field radar speeds,
                    calibrated GPS drives, road geometry measurements, IRC:67 sign audits, lux/sight-distance
                    readings, georeferenced crash logs, and before/after intervention outcomes.
                  </>
                );
              })()}
            </div>
          </div>

          {downloadStatus && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                downloadStatus.type === 'error'
                  ? 'border-[#FF4D61]/40 bg-[#FF4D61]/10 text-[#FFB3BC]'
                  : 'border-[#5DF2BC]/40 bg-[#5DF2BC]/10 text-[#A7F8DC]'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{downloadStatus.text}</span>
            </div>
          )}
        </section>

        {/* 7 Validation Domain Cards */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {domainsToRender.map((domain, idx) => (
            <article
              key={domain.id}
              className="rounded-2xl border border-white/10 bg-[#06222C]/92 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-[10.5px] font-mono text-[#8FA8AE]">
                      <span>DOMAIN 0{idx + 1}</span>
                      <span>·</span>
                      <span>{domain.modelVersion}</span>
                    </div>
                    <h3 className="mt-0.5 font-display text-base font-bold text-[#F5FAFA]">
                      {domain.domainName}
                    </h3>
                  </div>
                  <span className="rounded-md border border-[#FFB547]/40 bg-[#FFB547]/12 px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#FFD085]">
                    {domain.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                  <div className="rounded-xl border border-white/8 bg-[#03161D]/80 px-3 py-2">
                    <div className="text-[10px] text-[#8FA8AE]">Independent Samples</div>
                    <div className="mt-0.5 font-display text-base font-extrabold text-[#F5FAFA]">
                      {domain.independentSamples}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/8 bg-[#03161D]/80 px-3 py-2">
                    <div className="text-[10px] text-[#8FA8AE]">CSV Columns</div>
                    <div className="mt-0.5 font-display text-base font-extrabold text-[#5DF2BC]">
                      {domain.csvHeaders.length} fields
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-[11.5px] leading-relaxed">
                  <div>
                    <span className="font-semibold text-[#FFB547]">Missing Evidence: </span>
                    <span className="text-[#D6E6EA]">{domain.missingEvidence}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#5DF2BC]">Required Field Data: </span>
                    <span className="text-[#B7CCD1]">{domain.requiredFieldData}</span>
                  </div>
                  <div className="flex items-start gap-1.5 text-[11px] text-[#8FA8AE]">
                    <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
                    <span>{domain.dataSources.join(' · ')}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
                <span className="truncate max-w-[260px] font-mono text-[10px] text-[#7D989F]">
                  {domain.csvTemplateFilename}
                </span>
                <button
                  type="button"
                  disabled={busyId === domain.id}
                  onClick={() => handleDownloadTemplate(domain)}
                  className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#5DF2BC]/40 bg-[#0A313E] px-3 py-1.5 font-display text-xs font-bold text-[#5DF2BC] hover:bg-[#0E3F4F] disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>{busyId === domain.id ? 'Downloading...' : 'Download CSV Template'}</span>
                </button>
              </div>
            </article>
          ))}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-[#03161D]/70 px-4 py-3 text-xs text-[#9BB3B9]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5DF2BC]" />
          <span>
            Each CSV template includes the exact V10 backend ingestion headers plus one clearly
            illustrative example row showing expected units and ISO-8601 formatting.
          </span>
        </div>

        <AppModuleFooter moduleContext="Reports · Scientific Validation & Empirical Templates" />
      </div>
    </div>
  );
}
