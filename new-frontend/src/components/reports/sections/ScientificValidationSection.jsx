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
  gps_drive_telemetry: 'gps_journeys',
  road_geometry_audit: 'road_geometry',
  traffic_sign_audit: 'signs',
  night_visibility_validation: 'night_visibility',
  historical_crash_validation: 'crashes',
  intervention_effectiveness_validation: 'intervention_outcomes',
  };

const BACKEND_DOMAIN_KEY_MAP = {
  operating_speed: 'operatingSpeedPrediction',
  gps_drive_telemetry: 'speedComplianceMonitoring',
  road_geometry_audit: 'roadDesignAudit',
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
        <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#C2F75B]">
                <FlaskConical className="h-4 w-4" />
                <span>Scientific Validation &amp; Field Calibration Governance</span>
                <DataProvenanceBadge
                  state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                  compact
                />
              </div>
              <h2 className="mt-1 font-display text-xl font-extrabold text-[#F5F5F3]">
                7 Empirical Validation Domains · {reportContext.corridor.code} &amp; System-Wide
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#B8BBC0]">
                Tracks independent real-world validation across every SpeedTwin V10 module. No
                synthetic accuracy scores, fabricated R² values, or unverified crash-reduction
                percentages are ever reported.
              </p>
            </div>

            <button
              type="button"
              onClick={handleDownloadAllTemplates}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl bg-[#C2F75B] px-4 py-2 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download All 7 CSV Templates</span>
            </button>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-[#FFB547]/40 bg-[#2E281C] px-4 py-3 text-xs text-[#FFE2B3]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
            <div>
              <strong className="font-bold text-[#F5F5F3]">
                Current Validation Status: 0 / 7 Domains Evaluated (NOT_EVALUATED):
              </strong>{' '}
              Every domain below currently has <strong>0 independent field samples</strong>.
              Download the structured CSV templates to collect field radar speeds, calibrated GPS
              drives, road geometry measurements, IRC:67 sign audits, lux/sight-distance readings,
              georeferenced crash logs, and before/after intervention outcomes.
            </div>
          </div>

          {downloadStatus && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                downloadStatus.type === 'error'
                  ? 'border-[#FF5267]/40 bg-[#2F1D21] text-[#FFA3AE]'
                  : 'border-[#32D296]/40 bg-[#1C2D27] text-[#32D296]'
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
              className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-[10.5px] font-mono text-[#A1A5AC]">
                      <span>DOMAIN 0{idx + 1}</span>
                      <span>·</span>
                      <span>{domain.modelVersion}</span>
                    </div>
                    <h3 className="mt-0.5 font-display text-base font-bold text-[#F5F5F3]">
                      {domain.domainName}
                    </h3>
                  </div>
                  <span className="rounded-md border border-[#FFB547]/40 bg-[#2E281C] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#FFD085]">
                    {domain.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                  <div className="rounded-xl border border-[#393A3D] bg-[#232426] px-3 py-2">
                    <div className="text-[10px] text-[#A1A5AC]">Independent Samples</div>
                    <div className="mt-0.5 font-display text-base font-extrabold text-[#F5F5F3]">
                      {domain.independentSamples}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#393A3D] bg-[#232426] px-3 py-2">
                    <div className="text-[10px] text-[#A1A5AC]">CSV Columns</div>
                    <div className="mt-0.5 font-display text-base font-extrabold text-[#C2F75B]">
                      {domain.csvHeaders.length} fields
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-[11.5px] leading-relaxed">
                  <div>
                    <span className="font-semibold text-[#FFB547]">Missing Evidence: </span>
                    <span className="text-[#E3E4E5]">{domain.missingEvidence}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#C2F75B]">Required Field Data: </span>
                    <span className="text-[#B8BBC0]">{domain.requiredFieldData}</span>
                  </div>
                  <div className="flex items-start gap-1.5 text-[11px] text-[#A1A5AC]">
                    <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
                    <span>{domain.dataSources.join(' · ')}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#393A3D] pt-3">
                <span className="truncate max-w-[260px] font-mono text-[10px] text-[#A1A5AC]">
                  {domain.csvTemplateFilename}
                </span>
                <button
                  type="button"
                  disabled={busyId === domain.id}
                  onClick={() => handleDownloadTemplate(domain)}
                  className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#C2F75B]/45 bg-[#303925] px-3 py-1.5 font-display text-xs font-bold text-[#C2F75B] hover:bg-[#3A462B] disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>{busyId === domain.id ? 'Downloading...' : 'Download CSV Template'}</span>
                </button>
              </div>
            </article>
          ))}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#393A3D] bg-[#232426] px-4 py-3 text-xs text-[#B8BBC0]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#C2F75B]" />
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
