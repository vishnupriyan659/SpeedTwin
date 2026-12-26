import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Info, X } from 'lucide-react';
import { isBackendConfigured, speedtwinApi } from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useAnalyticsStudio } from '../AnalyticsContext.jsx';
import {
  HangingDetailTab,
  LocateMapButton,
  PrecisionBarChart,
} from '../AnalyticsControls.jsx';

function segmentMatchesBucket(spread, bucket) {
  if (typeof spread !== 'number' || !Number.isFinite(spread) || !bucket) return false;
  if (typeof bucket.min === 'number' && typeof bucket.max === 'number') {
    return spread >= bucket.min && spread <= bucket.max;
  }
  return true;
}

/**
 * Miniature inline SVG horizontal confidence-interval whisker glyph (20–100 km/h scale).
 * Shows exact screening benchmark point and interval span cleanly inside each table row.
 */
function IntervalWhiskerGlyph({ interval, benchmark }) {
  if (!Array.isArray(interval) || interval.length < 2) {
    return <span className="font-mono text-[11.5px] text-[#8F6074]">—</span>;
  }
  const minScale = 20;
  const maxScale = 100;
  const clampPct = (v) => Math.max(4, Math.min(96, ((v - minScale) / (maxScale - minScale)) * 100));
  const x1 = clampPct(interval[0]);
  const x2 = clampPct(interval[1]);
  const mid = typeof benchmark === 'number' ? clampPct(benchmark) : (x1 + x2) / 2;

  return (
    <div className="inline-flex items-center gap-2">
      <svg
        width="74"
        height="14"
        viewBox="0 0 100 14"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <line x1="2" y1="7" x2="98" y2="7" stroke="#E3A7AF" strokeOpacity="0.45" strokeWidth="1" />
        <line x1={x1} y1="7" x2={x2} y2="7" stroke="#B45309" strokeWidth="2.2" strokeLinecap="round" />
        <line x1={x1} y1="3.5" x2={x1} y2="10.5" stroke="#B45309" strokeWidth="1.4" strokeLinecap="round" />
        <line x1={x2} y1="3.5" x2={x2} y2="10.5" stroke="#B45309" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx={mid} cy="7" r="2.7" fill="#B83F59" stroke="#FFFDFB" strokeWidth="1" />
      </svg>
      <span className="font-mono text-[12px] text-[#6E4458] tabular-nums whitespace-nowrap">
        {interval[0]}–{interval[1]}
      </span>
    </div>
  );
}

export default function ValidationUncertaintySection({ analytics }) {
  const { validation, summary, corridor, segments } = analytics;
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);
  const { locateOnMap, openDetailPanel, detailPanel, openSegmentInspector } = useAnalyticsStudio();
  const backendLive = isBackendConfigured();

  const [systemRuns, setSystemRuns] = useState([]);
  const [chennaiVal, setChennaiVal] = useState(null);
  const [v11Uncertainty, setV11Uncertainty] = useState(null);
  const [v11Baselines, setV11Baselines] = useState(null);
  const [loadingVal, setLoadingVal] = useState(false);
  const [runningVal, setRunningVal] = useState(false);
  const [valError, setValError] = useState(null);
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState(null);
  const [selectedBucketIdx, setSelectedBucketIdx] = useState(null);

  useEffect(() => {
    setSelectedBucketIdx(null);
    setHoveredBucketIdx(null);
  }, [corridor?.id]);

  const loadValidation = async () => {
    if (!backendLive) return;
    setLoadingVal(true);
    setValError(null);
    const [sysRes, chRes, uncRes, baseRes] = await Promise.all([
      speedtwinApi.validation.summary(),
      speedtwinApi.validation.chennaiSpeed(),
      speedtwinApi.v11Validation.uncertainty(corridor?.id),
      speedtwinApi.v11Validation.baselines(corridor?.id),
    ]);
    setLoadingVal(false);
    if (uncRes.ok && uncRes.data) {
      setV11Uncertainty(uncRes.data.uncertainty || uncRes.data);
    }
    if (baseRes.ok && baseRes.data) {
      setV11Baselines(baseRes.data.baselines || baseRes.data);
    }
    if (sysRes.ok) {
      const list = Array.isArray(sysRes.data?.results)
        ? sysRes.data.results
        : Array.isArray(sysRes.data?.runs)
          ? sysRes.data.runs
          : [];
      setSystemRuns(list);
    } else if (sysRes.error) {
      setValError(sysRes.error);
    }
    if (chRes.ok && chRes.data) {
      setChennaiVal(chRes.data.validation || chRes.data);
    }
  };

  useEffect(() => {
    if (!backendLive) return;
    loadValidation();
  }, [backendLive]);

  const handleRunValidation = async () => {
    if (!backendLive) return;
    setRunningVal(true);
    setValError(null);
    const res = await speedtwinApi.validation.run(corridor?.id);
    setRunningVal(false);
    if (!res.ok) {
      setValError(
        res.error || 'Failed to execute scientific validation run (sign in as Engineer if required).'
      );
      return;
    }
    loadValidation();
  };

  const latestSysRun = systemRuns[0] || null;
  const sysSpeedMetrics = latestSysRun?.speedValidation || latestSysRun?.metrics?.speed || null;
  const chMetrics = chennaiVal?.metrics || chennaiVal?.summary || chennaiVal || null;

  const activeBucket =
    selectedBucketIdx !== null ? validation.uncertaintyBuckets[selectedBucketIdx] || null : null;
  const inspectedBucket =
    hoveredBucketIdx !== null
      ? validation.uncertaintyBuckets[hoveredBucketIdx]
      : activeBucket;

  const displayedUncertaintySegments = useMemo(() => {
    const valid = segments
      .filter((s) => typeof s.uncertaintySpreadKmh === 'number' && Number.isFinite(s.uncertaintySpreadKmh))
      .sort((a, b) => b.uncertaintySpreadKmh - a.uncertaintySpreadKmh);

    if (activeBucket) {
      return valid.filter((s) => segmentMatchesBucket(s.uncertaintySpreadKmh, activeBucket));
    }
    return valid.slice(0, 10);
  }, [segments, activeBucket]);

  const inspectedBandSegments = useMemo(() => {
    if (!inspectedBucket) return [];
    return segments.filter((s) => segmentMatchesBucket(s.uncertaintySpreadKmh, inspectedBucket));
  }, [segments, inspectedBucket]);

  const handleLocateBucketOnMap = (bucket, matched) => {
    if (!bucket || !matched.length) return;
    locateOnMap({
      segmentIds: matched.map((s) => s.id),
      visualMode: 'decision',
      title: `Uncertainty Band ${bucket.label}`,
      contextNote: `${matched.length} corridor segments with benchmark spread in ${bucket.label}`,
    });
  };

  const handleLocateSingleSegment = (seg) => {
    locateOnMap({
      segmentId: seg.id,
      visualMode: 'decision',
      title: `Uncertainty · Seg ${seg.segmentNumber}`,
      contextNote: `Spread ±${seg.uncertaintySpreadKmh} km/h · Evidence ${seg.evidenceCompletenessPct}%`,
    });
  };

  const openMethodologyPanel = () => {
    openDetailPanel({
      id: 'validation-methodology-limits',
      eyebrow: 'Validation · Epistemic Methodology',
      title: 'Methodology & Validation Limitations',
      subtitle: 'Distinguishing input-coverage spread from empirical ground-truth MAE/RMSE',
      tone: 'rose',
      content: (
        <div className="space-y-4 text-[13.5px] leading-relaxed text-[#6E4458]">
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B83F59]" />
            <p>
              Screening uncertainty intervals reflect input-coverage variance across the corridor
              dataset (such as unverified signage or missing speed probe samples) and do not
              constitute empirical model accuracy.
            </p>
          </div>
          {v11Uncertainty && (
            <div className="border-t border-[#E3A7AF]/65 pt-3.5 text-[12.5px] text-[#452637] space-y-1">
              <div className="font-semibold text-[#B83F59]">
                V11 Phase 1 Monte Carlo &amp; Baseline Benchmark Status (Live Backend)
              </div>
              <p className="text-[#6E4458]">
                Uncertainty Engine: {v11Uncertainty.status || 'CONNECTED'} · Baselines compared:{' '}
                {Array.isArray(v11Baselines?.models)
                  ? v11Baselines.models.length
                  : Array.isArray(v11Baselines?.comparisons)
                    ? v11Baselines.comparisons.length
                    : 'Configured'}
                . Independent rural NH-332 &amp; SH-58 field validation remains strictly separate from synthetic sensitivity simulations.
              </p>
            </div>
          )}
          <div className="border-t border-[#E3A7AF]/65 pt-3.5 text-[13px] text-[#5E4026]">
            <strong className="text-[#92400E]">Strict Scope Separation:</strong> Formal MAE and
            RMSE metrics are reported only when independent multi-corridor field validation runs
            are executed on the backend. Urban Chennai pilot holdouts remain isolated and never
            alter rural highway classifications.
          </div>
        </div>
      ),
    });
  };

  return (
    <div className="space-y-8">
      {/* 1. Unboxed Scientific Measurement Header & 3-Column Calibration Readout Strip */}
      <header className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E3A7AF]/65 pb-4">
          <div className="max-w-3xl">
            <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#B83F59]">
              Validation Governance &amp; Uncertainty Intervals
            </div>
            <h2 className="mt-1.5 font-editorial text-[26px] font-semibold leading-tight text-[#452637]">
              Evidence Coverage, Screening Spread &amp; Holdout Status ·{' '}
              <span className="font-sign tracking-wide text-[#B83F59]">{corridor.code}</span>
            </h2>
          </div>

          {backendLive && (
            <button
              type="button"
              onClick={handleRunValidation}
              disabled={runningVal || loadingVal}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-[9px] border border-[#B83F59] bg-[#B83F59] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#FFFDFB] hover:bg-[#9E334B] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${runningVal || loadingVal ? 'animate-spin' : ''}`} />
              <span>{runningVal ? 'Running Validation…' : 'Run Backend Validation'}</span>
            </button>
          )}
        </div>

        {valError && (
          <div className="border-l-2 border-[#D12E47] bg-[#FFF1F2] px-4 py-2 text-[13px] text-[#D12E47]">
            {valError}
          </div>
        )}

        {/* Hairline-Separated 3-Column Calibration Readout */}
        <div className="grid grid-cols-1 divide-y divide-[#E3A7AF]/60 border-b border-[#E3A7AF]/65 pb-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0 tabular-nums">
          <div className="py-3 sm:py-0 sm:pr-6">
            <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#8F6074]">
              1 · Evidence Completeness
            </div>
            <div className="mt-1.5 font-mono text-[28px] font-semibold leading-none text-[#452637]">
              {summary.avgEvidenceCompletenessPct ?? '—'}%
            </div>
            <div className="mt-1 text-[12px] text-[#6E4458]">
              Input availability across {segments.length} stretches — not model accuracy
            </div>
          </div>

          <div className="py-3 sm:py-0 sm:px-6">
            <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#8F6074]">
              2 · Mean Screening Spread
            </div>
            <div className="mt-1.5 font-mono text-[28px] font-semibold leading-none text-[#B45309]">
              ±{summary.avgUncertaintySpreadKmh ?? '—'}{' '}
              <span className="text-[14px] font-normal text-[#8F6074]">km/h</span>
            </div>
            <div className="mt-1 text-[12px] text-[#6E4458]">
              Range:{' '}
              {summary.uncertaintyRangeKmh
                ? `±${summary.uncertaintyRangeKmh[0]} to ±${summary.uncertaintyRangeKmh[1]} km/h`
                : 'Unavailable'}
            </div>
          </div>

          <div className="py-3 sm:py-0 sm:pl-6">
            <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#8F6074]">
              3 · Independent Holdout Status
            </div>
            <div className="mt-1.5 font-editorial text-[22px] font-semibold leading-snug text-[#452637]">
              {latestSysRun ? `${systemRuns.length} Run(s) Recorded` : 'Not Evaluated'}
            </div>
            <div className="mt-0.5 text-[12px] text-[#6E4458]">
              {latestSysRun
                ? 'System-wide multi-corridor holdout'
                : 'Awaiting independent field ground-truth set'}
            </div>
          </div>
        </div>

        <p className="text-[12.5px] leading-relaxed text-[#6E4458]">
          <strong className="font-semibold text-[#92400E]">Epistemic Distinction:</strong>{' '}
          {validation.completenessDisclaimer} SpeedTwin never fabricates accuracy percentages or
          synthetic Monte Carlo intervals.
        </p>
      </header>

      {/* 2. Asymmetric Scientific Desk: Precision SVG Spread Bars (ZERO Hover Rectangles) + Whisker Interval Table */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start border-t border-[#E3A7AF]/65 pt-6">
        {/* Left (5 cols): PrecisionBarChart — ZERO transparent hover rectangles, ZERO blank void */}
        <div data-uncertainty-chart-card="true" className="lg:col-span-5 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-editorial text-[19px] font-semibold text-[#452637]">
              Segment Uncertainty Spread
            </h3>
            <span className="font-mono text-[12px] font-semibold text-[#B45309] tabular-nums">
              n = {summary.uncertaintySampleCount}
            </span>
          </div>

          {/* Non-Obscuring Hairline Readout Strip */}
          <div
            aria-live="polite"
            className="flex min-h-[38px] flex-wrap items-center justify-between gap-2 border-y border-[#E3A7AF]/55 py-1.5 text-[12.5px] tabular-nums"
          >
            {inspectedBucket ? (
              <>
                <span className="font-medium text-[#452637]">
                  <strong className="font-mono">{inspectedBucket.label}</strong> ·{' '}
                  <strong className="font-mono text-[#B83F59]">
                    {inspectedBucket.count} seg{inspectedBucket.count === 1 ? '' : 's'}
                  </strong>
                </span>
                <div className="flex items-center gap-2">
                  {inspectedBandSegments.length > 0 && (
                    <LocateMapButton
                      label={`Locate ${inspectedBandSegments.length}`}
                      compact
                      onClick={() => handleLocateBucketOnMap(inspectedBucket, inspectedBandSegments)}
                    />
                  )}
                  {activeBucket && (
                    <button
                      type="button"
                      onClick={() => setSelectedBucketIdx(null)}
                      className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#B83F59] hover:underline cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <span className="text-[12px] text-[#8F6074]">
                Hover a bar to read count · click to pin filter &amp; highlight on map
              </span>
            )}
          </div>

          <PrecisionBarChart
            data={validation.uncertaintyBuckets}
            valueKey="count"
            labelKey="label"
            getColor={(_item, idx) => (selectedBucketIdx === idx ? '#B83F59' : '#FFB547')}
            selectedIndex={selectedBucketIdx}
            hoveredIndex={hoveredBucketIdx}
            onHoverIndex={setHoveredBucketIdx}
            onSelectIndex={(idx) => setSelectedBucketIdx((prev) => (prev === idx ? null : idx))}
            height={208}
            ariaLabel="Segment uncertainty spread distribution"
          />

          <div className="flex items-center justify-between border-t border-[#E3A7AF]/45 pt-2.5 text-[12px] text-[#6E4458] tabular-nums">
            <span>
              Spread envelope:{' '}
              <strong className="font-mono text-[#452637]">
                {summary.uncertaintyRangeKmh
                  ? `±${summary.uncertaintyRangeKmh[0]} to ±${summary.uncertaintyRangeKmh[1]} km/h`
                  : 'Unavailable'}
              </strong>
            </span>
          </div>
        </div>

        {/* Right (7 cols): Unboxed Confidence-Interval Whisker Table */}
        <div className="lg:col-span-7 lg:border-l lg:border-[#E3A7AF]/60 lg:pl-7 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-editorial text-[19px] font-semibold text-[#452637]">
                {activeBucket
                  ? `Segments in ${activeBucket.label} Spread Band`
                  : 'Widest Benchmark Uncertainty Intervals'}
              </h3>
              <p className="mt-0.5 text-[12.5px] text-[#6E4458]">
                {activeBucket
                  ? `${displayedUncertaintySegments.length} matching stretch${displayedUncertaintySegments.length === 1 ? '' : 'es'} — click any row to inspect`
                  : 'Top 10 stretches where incomplete field inputs widen the screening interval'}
              </p>
            </div>
            {activeBucket && (
              <div className="flex items-center gap-2">
                {displayedUncertaintySegments.length > 0 && (
                  <LocateMapButton
                    label="Locate Band"
                    compact
                    onClick={() =>
                      handleLocateBucketOnMap(activeBucket, displayedUncertaintySegments)
                    }
                  />
                )}
                <button
                  type="button"
                  onClick={() => setSelectedBucketIdx(null)}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#6E4458] hover:text-[#B83F59] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto st-scroll-blossom">
            {displayedUncertaintySegments.length === 0 ? (
              <div className="py-8 text-center text-[13.5px] text-[#6E4458]">
                No segments fall within this uncertainty band on {corridor.code}.
              </div>
            ) : (
              <table className="w-full min-w-[590px] border-collapse text-left text-[13px] tabular-nums">
                <thead>
                  <tr className="border-b border-[#E3A7AF]/70 text-[11px] uppercase tracking-[0.06em] text-[#8F6074]">
                    <th className="py-2 pr-3 font-semibold">Segment</th>
                    <th className="px-2 py-2 font-semibold">Road Context</th>
                    <th className="px-2 py-2 font-semibold text-right">Spread</th>
                    <th className="px-2 py-2 font-semibold">Interval (km/h)</th>
                    <th className="px-2 py-2 font-semibold text-right">Evidence</th>
                    <th className="pl-2 py-2 font-semibold text-right">Map</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3A7AF]/45">
                  {displayedUncertaintySegments.map((seg) => {
                    const active = selectedSegmentId === seg.id || hoveredSegmentId === seg.id;
                    return (
                      <tr
                        key={seg.id}
                        onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                        onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                        onClick={() => openSegmentInspector(seg.id, { focusMap: false })}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-[#FFF0EB]' : 'hover:bg-[#FFF8F5]'
                        }`}
                      >
                        <td className="py-2.5 pr-3 font-mono font-semibold text-[#452637] whitespace-nowrap">
                          Seg {seg.segmentNumber}
                        </td>
                        <td className="px-2 py-2.5 text-[#452637]">{seg.roadContext}</td>
                        <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#B45309] whitespace-nowrap">
                          ±{seg.uncertaintySpreadKmh} km/h
                        </td>
                        <td className="px-2 py-2.5">
                          <IntervalWhiskerGlyph
                            interval={seg.confidenceIntervalKmh}
                            benchmark={seg.preliminaryBenchmarkKmh}
                          />
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono font-medium text-[#452637]">
                          {seg.evidenceCompletenessPct}%
                        </td>
                        <td
                          className="pl-2 py-2.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <LocateMapButton
                            label="Locate"
                            compact
                            onClick={() => handleLocateSingleSegment(seg)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>

      {/* 3. Unboxed Hairline-Separated Validation Scope Comparison (Zero Identical Boxed Cards) */}
      <section className="grid grid-cols-1 gap-8 border-t border-[#E3A7AF]/65 pt-6 lg:grid-cols-2 lg:gap-10">
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#B83F59]">
              System-Wide Scope · Multi-Corridor
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#6E4458]">
              {latestSysRun ? `${systemRuns.length} run(s) logged` : 'Not evaluated'}
            </span>
          </div>
          <h3 className="font-editorial text-[19px] font-semibold text-[#452637]">
            Independent Model Validation
          </h3>
          <p className="text-[13px] leading-relaxed text-[#6E4458]">
            Evaluates screening benchmarks against independent highway field measurements across
            multiple corridors (MAE &amp; RMSE). Never assigned to {corridor.code} individually.
          </p>

          <dl className="grid grid-cols-2 gap-4 border-t border-[#E3A7AF]/50 pt-3.5 sm:grid-cols-4 tabular-nums">
            {[
              {
                label: 'Latest Run',
                value: latestSysRun?.createdAt ? String(latestSysRun.createdAt).slice(0, 10) : 'Not run',
              },
              {
                label: 'Sample n',
                value:
                  sysSpeedMetrics?.sampleCount != null
                    ? String(sysSpeedMetrics.sampleCount)
                    : latestSysRun?.sampleCount != null
                      ? String(latestSysRun.sampleCount)
                      : 'Pending',
              },
              {
                label: 'MAE',
                value: sysSpeedMetrics?.maeKmh != null ? `${sysSpeedMetrics.maeKmh} km/h` : '—',
              },
              {
                label: 'RMSE',
                value: sysSpeedMetrics?.rmseKmh != null ? `${sysSpeedMetrics.rmseKmh} km/h` : '—',
              },
            ].map((m) => (
              <div key={m.label}>
                <dt className="text-[11px] text-[#8F6074]">{m.label}</dt>
                <dd className="mt-1 font-mono text-[13.5px] font-semibold text-[#452637]">
                  {m.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="space-y-3 lg:border-l lg:border-[#C6CCE3]/80 lg:pl-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#0284C7]">
              Isolated Urban Pilot · Never Blended
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#52608C]">
              {backendLive && chennaiVal ? 'Connected' : 'Not evaluated'}
            </span>
          </div>
          <h3 className="font-editorial text-[19px] font-semibold text-[#452637]">
            Chennai Urban Speed Validation
          </h3>
          <p className="text-[13px] leading-relaxed text-[#6E4458]">
            Kept completely separate from rural national and state corridors ({corridor.code}).
            Urban holdout residuals never alter rural corridor classifications.
          </p>

          <dl className="grid grid-cols-3 gap-4 border-t border-[#C6CCE3]/70 pt-3.5 tabular-nums">
            {[
              {
                label: 'Holdout Model',
                value: chMetrics?.comparisonModel || (chennaiVal ? 'TomTom Holdout' : 'Not run'),
              },
              {
                label: 'Urban Sample n',
                value:
                  chMetrics?.sampleSize != null
                    ? String(chMetrics.sampleSize)
                    : chMetrics?.observationCount != null
                      ? String(chMetrics.observationCount)
                      : 'Pending',
              },
              {
                label: 'Residual MAE',
                value: chMetrics?.maeKmh != null ? `${chMetrics.maeKmh} km/h` : '—',
              },
            ].map((m) => (
              <div key={m.label}>
                <dt className="text-[11px] text-[#52608C]">{m.label}</dt>
                <dd className="mt-1 font-mono text-[13.5px] font-semibold text-[#452637]">
                  {m.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 4. Hanging Engineering Tab for Methodology */}
      <footer className="border-t border-[#E3A7AF]/65 pt-3">
        <div className="flex flex-wrap items-center gap-3">
          <HangingDetailTab
            title="Methodology & Validation Limitations"
            meta="Epistemic boundaries"
            active={detailPanel?.id === 'validation-methodology-limits'}
            onClick={openMethodologyPanel}
          />
        </div>
      </footer>
    </div>
  );
}
