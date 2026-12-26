import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, RotateCcw, ShieldAlert, AlertTriangle } from 'lucide-react';
import { SPEED_CONTEXT_FILTERS } from '../../../adapters/analyticsAdapter.js';
import { computeDriverGuidanceForSegment } from '../../../engine/liveDriveNavRoute.js';
import { VEHICLE_CATEGORIES } from '../../../services/apiContracts.ts';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useAnalyticsStudio } from '../AnalyticsContext.jsx';
import SignatureSpeedProfile from '../SignatureSpeedProfile.jsx';
import { RoadSignMiniSvg } from '../AnalyticsGraphics.jsx';
import {
  CompareLanesButton,
  HangingDetailTab,
  LocateMapButton,
  PrecisionBarChart,
} from '../AnalyticsControls.jsx';

const TONE_COLORS = {
  normal: '#35E5AA',
  caution: '#FFB547',
  elevated: '#FF8A3D',
  high: '#FF4D61',
  severe: '#D12E47',
  muted: '#94A3B8',
};

function matchesDiffBucket(seg, bucketId) {
  if (!bucketId) return true;
  const d = seg.benchmarkDifferentialKmh;
  if (bucketId === 'unavailable') return d === null;
  if (d === null) return false;
  if (bucketId === 'below-0') return d <= 0;
  if (bucketId === '1-5') return d > 0 && d <= 5;
  if (bucketId === '6-10') return d > 5 && d <= 10;
  if (bucketId === '11-15') return d > 10 && d <= 15;
  if (bucketId === 'over-15') return d > 15;
  return true;
}

/**
 * Stateful Detail Sheet: 6-Source Speed Comparison & Vehicle Driver Guidance
 * Rendered inside SuspendedDetailPanelHost so vehicle/night toggles re-render live.
 */
function SpeedSourcesSheet({ segment, locateOnMap }) {
  const [vehicle, setVehicle] = useState('passenger_car');
  const [nightMode, setNightMode] = useState(false);
  const [liveExplain, setLiveExplain] = useState(null);
  const [ruralCoverage, setRuralCoverage] = useState(null);

  useEffect(() => {
    if (!isBackendConfigured() || !segment || !isValidMongoObjectId(segment.id)) {
      setLiveExplain(null);
      setRuralCoverage(null);
      return undefined;
    }
    let active = true;
    Promise.all([
      speedtwinApi.speed.segmentGuidance(segment.id),
      speedtwinApi.speed.ruralCoverage(),
    ]).then(([expRes, covRes]) => {
      if (!active) return;
      if (expRes.ok) setLiveExplain(expRes.data);
      if (covRes.ok) setRuralCoverage(covRes.data?.coverage || covRes.data);
    });
    return () => {
      active = false;
    };
  }, [segment?.id]);

  const guidance = useMemo(() => {
    if (!segment) return null;
    const enriched = liveExplain
      ? {
          ...segment,
          backendDriverGuidance: liveExplain.driverGuidance,
          backendSpeedCategories: liveExplain.categories,
        }
      : segment;
    return computeDriverGuidanceForSegment(enriched, vehicle, { isNightTime: nightMode });
  }, [segment, liveExplain, vehicle, nightMode]);

  if (!segment || !guidance) return null;

  const sources = [
    {
      id: 'posted',
      label: 'Verified Posted Limit',
      value: guidance.verifiedPostedLimitKmh,
      display:
        guidance.verifiedPostedLimitKmh !== null
          ? `${guidance.verifiedPostedLimitKmh} km/h`
          : 'Unverified',
      note:
        guidance.verifiedPostedLimitKmh !== null
          ? 'Field-verified IRC:67 legal sign'
          : 'No field-verified sign logged',
      color: '#452637',
    },
    {
      id: 'osm',
      label: 'OSM Recorded Speed Tag',
      value: guidance.osmRecordedSpeedKmh ?? null,
      display:
        guidance.osmRecordedSpeedKmh != null
          ? `${guidance.osmRecordedSpeedKmh} km/h`
          : 'Not tagged',
      note: 'Crowdsourced OpenStreetMap metadata',
      color: '#6E4458',
    },
    {
      id: 'observed',
      label: 'Observed Traffic Speed',
      value: liveExplain?.categories?.observedTrafficSpeedKmh ?? null,
      display:
        liveExplain?.categories?.observedTrafficSpeedKmh != null
          ? `${liveExplain.categories.observedTrafficSpeedKmh} km/h`
          : 'Unavailable',
      note:
        liveExplain?.categories?.observedTrafficSpeedKmh != null
          ? 'Live/cached observed speed probe (separate from model prediction)'
          : ruralCoverage?.tomtomRuralProbeStatus
            ? `Rural traffic probe: ${ruralCoverage.tomtomRuralProbeStatus} (requires ≥ 3 field V85 samples)`
            : 'Requires ≥ 3 independent field V85 samples',
      color: '#8F6074',
    },
    {
      id: 'predicted',
      label: 'Predicted Operating Speed (V85)',
      value: segment.operatingSpeedKmh,
      display: segment.operatingSpeedKmh !== null ? `${segment.operatingSpeedKmh} km/h` : 'Unavailable',
      note: 'Modelled corridor screening estimate',
      color: '#0284C7',
    },
    {
      id: 'benchmark',
      label: 'Safe-Speed Benchmark',
      value: guidance.experimentalBenchmarkKmh,
      display:
        guidance.experimentalBenchmarkKmh !== null
          ? `${guidance.experimentalBenchmarkKmh} km/h`
          : 'Unavailable',
      note: 'Engineering reference — not a legal limit',
      color: '#0E7A56',
    },
    {
      id: 'livegps',
      label: 'Live GPS Speed',
      value: null,
      display: 'Inactive',
      note: 'Active only inside Live Drive navigation',
      color: '#9A687A',
    },
  ];

  return (
    <div className="space-y-5 tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E3A7AF]/50 pb-3.5">
        <div className="flex items-center gap-2.5">
          <RoadSignMiniSvg
            kind={guidance.verifiedPostedLimitKmh !== null ? 'speed' : 'unverified'}
            value={guidance.verifiedPostedLimitKmh}
            size={34}
          />
          <DataProvenanceBadge
            state={isBackendConfigured() ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
            compact
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Preview guidance for vehicle category"
            value={vehicle}
            onChange={(e) => setVehicle(e.target.value)}
            className="st-focus-ring rounded-[8px] border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-1.5 text-[12px] font-medium text-[#452637] cursor-pointer"
          >
            {VEHICLE_CATEGORIES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setNightMode((v) => !v)}
            className={`st-focus-ring rounded-[8px] border px-2.5 py-1.5 text-[12px] font-semibold cursor-pointer ${
              nightMode
                ? 'border-[#374578] bg-[#374578] text-[#FFFDFB]'
                : 'border-[#E3A7AF] bg-[#FFFDFB] text-[#6E4458] hover:text-[#452637]'
            }`}
          >
            {nightMode ? 'Night: ON' : 'Daytime'}
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {sources.map((src) => {
          const barPct =
            typeof src.value === 'number'
              ? Math.min(100, Math.max(8, (src.value / 100) * 100))
              : 0;
          return (
            <div key={src.id} className="space-y-1">
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[13px] font-semibold text-[#452637]">{src.label}</span>
                  <span className="block text-[11.5px] text-[#8F6074]">{src.note}</span>
                </div>
                <span
                  className="shrink-0 font-mono text-[13.5px] font-semibold"
                  style={{ color: src.value !== null ? src.color : '#8F6074' }}
                >
                  {src.display}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F5E8EA]">
                {barPct > 0 ? (
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{ width: `${barPct}%`, backgroundColor: src.color }}
                  />
                ) : (
                  <div className="h-full w-full border-b border-dashed border-[#D9B6BE]" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-[#E3A7AF]/50 pt-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#452637]">
            {guidance.numericalGuidanceSuppressed ? (
              <AlertTriangle className="h-4 w-4 text-[#B45309]" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-[#B83F59]" />
            )}
            <span>
              {guidance.numericalGuidanceSuppressed
                ? 'Numeric Guidance Suppressed'
                : guidance.advisorySpeedKmh != null
                  ? `${guidance.advisorySpeedKmh} km/h Advisory`
                  : 'Advisory Unavailable'}
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold uppercase text-[#6E4458]">
            {guidance.confidence}
          </span>
        </div>

        <p className="text-[13px] leading-relaxed text-[#6E4458]">
          {guidance.numericalGuidanceSuppressed
            ? guidance.suppressionReason || guidance.cautionMessage
            : guidance.cautionMessage}
        </p>

        {guidance.cautionReasons?.length > 0 && (
          <ul className="space-y-1 text-[12px] text-[#6E4458] list-disc pl-4">
            {guidance.cautionReasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-[#E3A7AF]/50 pt-3 flex items-center justify-between gap-2">
        <span className="text-[12px] text-[#8F6074]">
          Evidence {segment.evidenceCompletenessPct}% · Field V85 validation pending
        </span>
        <LocateMapButton
          compact
          label="Locate on Map"
          onClick={() =>
            locateOnMap({
              segmentId: segment.id,
              visualMode: 'exceedance',
              title: `Segment ${segment.segmentNumber} · Speed Sources`,
              contextNote: `${segment.startKm.toFixed(2)}–${segment.endKm.toFixed(2)} km`,
            })
          }
        />
      </div>
    </div>
  );
}

/**
 * Stateful Detail Sheet: Full Sortable Segment Speed Audit Register
 */
function SpeedAuditRegisterSheet({ segments, locateOnMap, openSegmentInspector }) {
  const [sortField, setSortField] = useState('benchmarkDifferentialKmh');
  const [sortDir, setSortDir] = useState('desc');

  const comparedSegmentIds = useAppStore((s) => s.analytics.comparedSegmentIds);
  const toggleAnalyticsCompareSegment = useAppStore((s) => s.toggleAnalyticsCompareSegment);

  const sorted = useMemo(() => {
    const list = [...segments];
    list.sort((a, b) => {
      const va = a[sortField];
      const vb = b[sortField];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      return sortDir === 'asc' ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
    return list;
  }, [segments, sortField, sortDir]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  return (
    <div className="overflow-x-auto st-scroll-blossom">
      <table className="w-full min-w-[500px] border-collapse text-left text-[12.5px] tabular-nums">
        <thead>
          <tr className="border-b border-[#E3A7AF]/60 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#8F6074]">
            <th className="py-2 pr-2">Cmp</th>
            {[
              { id: 'segmentNumber', label: 'Seg', align: 'left' },
              { id: 'operatingSpeedKmh', label: 'V85', align: 'right' },
              { id: 'preliminaryBenchmarkKmh', label: 'Bench', align: 'right' },
              { id: 'recordedPostedLimitKmh', label: 'Posted', align: 'right' },
              { id: 'benchmarkDifferentialKmh', label: 'Diff', align: 'right' },
            ].map((col) => (
              <th
                key={col.id}
                className={`px-2 py-2 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
              >
                <button
                  type="button"
                  onClick={() => handleSort(col.id)}
                  className={`inline-flex items-center gap-1 hover:text-[#452637] cursor-pointer ${
                    sortField === col.id ? 'text-[#B83F59]' : ''
                  }`}
                >
                  <span>{col.label}</span>
                  <ArrowUpDown className="h-3 w-3 opacity-70" />
                </button>
              </th>
            ))}
            <th className="pl-2 py-2 text-right">Map</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E3A7AF]/40">
          {sorted.map((seg) => {
            const isCompared = comparedSegmentIds.includes(seg.id);
            return (
              <tr
                key={seg.id}
                onClick={() => openSegmentInspector(seg.id)}
                className="cursor-pointer hover:bg-[#FFF5F2] transition-colors"
              >
                <td className="py-2 pr-2" onClick={(e) => e.stopPropagation()}>
                  <CompareLanesButton
                    compact
                    label=""
                    active={isCompared}
                    ariaLabel={`Toggle Segment ${seg.segmentNumber} in comparison`}
                    onClick={() => toggleAnalyticsCompareSegment(seg.id)}
                  />
                </td>
                <td className="px-2 py-2">
                  <div className="font-mono font-semibold text-[#452637]">Seg {seg.segmentNumber}</div>
                  <div className="text-[11px] text-[#8F6074] truncate max-w-[125px]">{seg.roadContext}</div>
                </td>
                <td className="px-2 py-2 text-right font-mono font-semibold text-[#0284C7]">
                  {seg.operatingSpeedKmh ?? '—'}
                </td>
                <td className="px-2 py-2 text-right font-mono font-semibold text-[#0E7A56]">
                  {seg.preliminaryBenchmarkKmh ?? '—'}
                </td>
                <td className="px-2 py-2 text-right font-mono text-[#452637]">
                  {seg.recordedPostedLimitKmh ?? 'Unver.'}
                </td>
                <td
                  className={`px-2 py-2 text-right font-mono font-semibold ${
                    seg.benchmarkDifferentialKmh === null
                      ? 'text-[#8F6074]'
                      : seg.benchmarkDifferentialKmh > 0
                        ? 'text-[#D12E47]'
                        : 'text-[#0E7A56]'
                  }`}
                >
                  {seg.benchmarkDifferentialKmh !== null
                    ? `${seg.benchmarkDifferentialKmh > 0 ? '+' : ''}${seg.benchmarkDifferentialKmh}`
                    : '—'}
                </td>
                <td className="pl-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                  <LocateMapButton
                    compact
                    label=""
                    ariaLabel={`Locate Segment ${seg.segmentNumber} on map`}
                    onClick={() =>
                      locateOnMap({
                        segmentId: seg.id,
                        visualMode: 'exceedance',
                        title: `Segment ${seg.segmentNumber} · Speed Audit`,
                        contextNote: `${seg.startKm.toFixed(2)}–${seg.endKm.toFixed(2)} km · ${seg.roadContext}`,
                      })
                    }
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function SpeedIntelligenceSection({ analytics, filteredSegments }) {
  const { locateOnMap, openSegmentInspector, openDetailPanel, detailPanel } = useAnalyticsStudio();

  const [hoveredBucketIdx, setHoveredBucketIdx] = useState(null);
  const [selectedBucketIdx, setSelectedBucketIdx] = useState(null);

  const contextFilter = useAppStore((s) => s.analytics.contextFilter);
  const riskFilter = useAppStore((s) => s.analytics.riskFilter);
  const setAnalyticsContextFilter = useAppStore((s) => s.setAnalyticsContextFilter);
  const resetAnalyticsFilters = useAppStore((s) => s.resetAnalyticsFilters);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);

  const { summary, diffBuckets, roadContextComparisons, speedTransitions, safetyZoneSummaries } =
    analytics;

  useEffect(() => {
    setSelectedBucketIdx(null);
    setHoveredBucketIdx(null);
  }, [analytics.corridor.id]);

  const activeBucket =
    selectedBucketIdx !== null ? diffBuckets[selectedBucketIdx] || null : null;
  const inspectedBucket =
    hoveredBucketIdx !== null ? diffBuckets[hoveredBucketIdx] || null : activeBucket;

  const effectiveSegments = useMemo(
    () =>
      activeBucket
        ? filteredSegments.filter((s) => matchesDiffBucket(s, activeBucket.id))
        : filteredSegments,
    [filteredSegments, activeBucket]
  );

  const isFiltered =
    contextFilter !== 'all' || riskFilter !== 'ALL' || Boolean(activeBucket);

  const inspectedSegment = useMemo(() => {
    if (selectedSegmentId) {
      const found = analytics.segments.find((s) => s.id === selectedSegmentId);
      if (found) return found;
    }
    return analytics.priorityQueue?.[0] || effectiveSegments[0] || analytics.segments[0] || null;
  }, [selectedSegmentId, analytics.segments, analytics.priorityQueue, effectiveSegments]);

  const handleLocateBucketOnMap = (bucket) => {
    if (!bucket) return;
    const matches = filteredSegments.filter((s) => matchesDiffBucket(s, bucket.id));
    if (matches.length === 0) return;
    locateOnMap({
      segmentIds: matches.map((s) => s.id),
      visualMode: 'exceedance',
      title: `Speed Band: ${bucket.label}`,
      contextNote: `${matches.length} segment${matches.length === 1 ? '' : 's'} · ${bucket.range}`,
    });
  };

  const openSourcesSheet = () => {
    if (!inspectedSegment) return;
    openDetailPanel({
      id: `speed-sources-${inspectedSegment.id}`,
      eyebrow: `Speed Intelligence · Segment ${inspectedSegment.segmentNumber}`,
      title: '6-Source Speed Comparison & Guidance',
      subtitle: `${inspectedSegment.roadContext} · ${inspectedSegment.startKm.toFixed(2)}–${inspectedSegment.endKm.toFixed(2)} km`,
      tone: 'rose',
      wide: true,
      content: <SpeedSourcesSheet segment={inspectedSegment} locateOnMap={locateOnMap} />,
    });
  };

  const openCoverageZonesSheet = () => {
    openDetailPanel({
      id: 'speed-coverage-zones',
      eyebrow: `${analytics.corridor.code} · Signage & Zones`,
      title: 'Posted Speed Coverage & Safety Zones',
      subtitle: `${summary.verifiedPostedLimitCount} verified · ${summary.missingPostedLimitCount} unverified segments`,
      tone: 'rose',
      content: (
        <div className="space-y-5 tabular-nums">
          <div className="grid grid-cols-2 divide-x divide-[#E3A7AF]/55 border-y border-[#E3A7AF]/55 py-3">
            <div className="pr-4">
              <div className="text-[11.5px] text-[#8F6074]">Verified Posted Limits</div>
              <div className="mt-1 font-mono text-[22px] font-semibold text-[#B83F59]">
                {summary.verifiedPostedLimitCount}{' '}
                <span className="text-[12px] font-normal text-[#8F6074]">
                  ({summary.postedLimitCoveragePct}%)
                </span>
              </div>
            </div>
            <div className="pl-4">
              <div className="text-[11.5px] text-[#8F6074]">Unverified Signage</div>
              <div className="mt-1 font-mono text-[22px] font-semibold text-[#B45309]">
                {summary.missingPostedLimitCount}{' '}
                <span className="text-[12px] font-normal text-[#8F6074]">
                  ({100 - summary.postedLimitCoveragePct}%)
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074]">
              Continuous Safety Zones
            </div>
            <div className="divide-y divide-[#E3A7AF]/40">
              {safetyZoneSummaries.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() =>
                    z.firstSegmentId &&
                    locateOnMap({
                      segmentId: z.firstSegmentId,
                      visualMode: 'exceedance',
                      title: z.name,
                      contextNote: `${z.segmentCount} segments · ${z.exceedanceCount} exceed benchmark`,
                    })
                  }
                  className="st-focus-ring flex w-full items-center justify-between py-2.5 text-left hover:text-[#B83F59] cursor-pointer"
                >
                  <div className="min-w-0 pr-3">
                    <div className="truncate text-[13.5px] font-semibold text-[#452637]">{z.name}</div>
                    <div className="text-[11.5px] text-[#8F6074]">
                      {z.segmentCount} segs · {z.exceedanceCount} exceed benchmark
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono text-[12px]">
                    <div className="font-semibold text-[#0284C7]">{z.avgOperatingSpeedKmh ?? '—'} km/h</div>
                    <div className="text-[11px] text-[#0E7A56]">Bench {z.avgBenchmarkKmh ?? '—'}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ),
    });
  };

  const openContextComparisonSheet = () => {
    openDetailPanel({
      id: 'speed-context-comparison',
      eyebrow: `${analytics.corridor.code} · Environment Breakdown`,
      title: 'Road Context Speed Comparison',
      subtitle: 'Operating V85 vs safe-speed benchmark grouped by road frontage',
      tone: 'rose',
      wide: true,
      content: (
        <div className="overflow-x-auto st-scroll-blossom">
          <table className="w-full min-w-[460px] border-collapse text-left text-[12.5px] tabular-nums">
            <thead>
              <tr className="border-b border-[#E3A7AF]/60 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#8F6074]">
                <th className="py-2 pr-3">Road Context</th>
                <th className="px-2 py-2 text-right">Segs</th>
                <th className="px-2 py-2 text-right">V85</th>
                <th className="px-2 py-2 text-right">Bench</th>
                <th className="px-2 py-2 text-right">Diff</th>
                <th className="pl-2 py-2 text-right">Verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3A7AF]/40">
              {roadContextComparisons.map((row) => (
                <tr key={row.roadContext}>
                  <td className="py-2.5 pr-3 font-medium text-[#452637]">{row.roadContext}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-[#6E4458]">{row.segmentCount}</td>
                  <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#0284C7]">
                    {row.avgOperatingSpeedKmh ?? '—'}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#0E7A56]">
                    {row.avgBenchmarkKmh ?? '—'}
                  </td>
                  <td
                    className={`px-2 py-2.5 text-right font-mono font-semibold ${
                      row.avgDifferentialKmh === null
                        ? 'text-[#8F6074]'
                        : row.avgDifferentialKmh > 0
                          ? 'text-[#D12E47]'
                          : 'text-[#0E7A56]'
                    }`}
                  >
                    {row.avgDifferentialKmh !== null
                      ? `${row.avgDifferentialKmh > 0 ? '+' : ''}${row.avgDifferentialKmh}`
                      : '—'}
                  </td>
                  <td className="pl-2 py-2.5 text-right font-mono text-[#6E4458]">
                    {row.postedVerifiedCount}/{row.segmentCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ),
    });
  };

  const openTransitionsSheet = () => {
    openDetailPanel({
      id: 'speed-transitions',
      eyebrow: `${analytics.corridor.code} · Step Changes`,
      title: 'Abrupt Speed Transitions',
      subtitle: 'Steps ≥ 12 km/h operating speed or ≥ 15 km/h safe-speed benchmark',
      tone: 'rose',
      content: (
        <div className="divide-y divide-[#E3A7AF]/45 tabular-nums">
          {speedTransitions.length === 0 ? (
            <p className="py-4 text-[13.5px] text-[#6E4458]">
              No abrupt speed transitions detected along this corridor.
            </p>
          ) : (
            speedTransitions.slice(0, 14).map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-mono text-[13px] font-semibold text-[#452637]">
                    <span>
                      Seg {t.fromSegmentNumber} → {t.toSegmentNumber}
                    </span>
                    <span className="text-[11.5px] font-normal text-[#8F6074]">
                      {t.chainageKm.toFixed(2)} km
                    </span>
                  </div>
                  <div className="truncate text-[12px] text-[#6E4458]">
                    {t.fromContext} → {t.toContext}
                  </div>
                  <div className="mt-0.5 flex items-center gap-3 font-mono text-[11.5px]">
                    {t.benchmarkDeltaKmh !== null && (
                      <span className="text-[#0E7A56]">
                        Bench {t.benchmarkDeltaKmh > 0 ? '+' : ''}
                        {t.benchmarkDeltaKmh}
                      </span>
                    )}
                    {t.operatingDeltaKmh !== null && (
                      <span className="text-[#0284C7]">
                        V85 {t.operatingDeltaKmh > 0 ? '+' : ''}
                        {t.operatingDeltaKmh}
                      </span>
                    )}
                  </div>
                </div>
                <LocateMapButton
                  compact
                  label="Locate"
                  onClick={() =>
                    locateOnMap({
                      segmentId: t.segmentId,
                      visualMode: 'exceedance',
                      title: `Speed Transition · Seg ${t.fromSegmentNumber} → ${t.toSegmentNumber}`,
                      contextNote: `${t.chainageKm.toFixed(2)} km · ${t.fromContext} → ${t.toContext}`,
                    })
                  }
                />
              </div>
            ))
          )}
        </div>
      ),
    });
  };

  const openAuditRegisterSheet = () => {
    openDetailPanel({
      id: 'speed-audit-register',
      eyebrow: `${analytics.corridor.code} · Full Register`,
      title: 'Segment Speed Audit Register',
      subtitle: `${effectiveSegments.length} segments · Sort columns, toggle compare, or locate on map`,
      tone: 'rose',
      wide: true,
      content: (
        <SpeedAuditRegisterSheet
          segments={effectiveSegments}
          locateOnMap={locateOnMap}
          openSegmentInspector={openSegmentInspector}
        />
      ),
    });
  };

  const openLegalBenchmarkSheet = () => {
    openDetailPanel({
      id: 'speed-legal-vs-benchmark',
      eyebrow: 'Speed Methodology',
      title: 'Engineering Benchmark vs Legal Speed Limit',
      subtitle: `${analytics.corridor.code} · Legal & scientific boundary`,
      tone: 'rose',
      content: (
        <div className="space-y-4">
          <p>
            Operating speed exceeding the safe-speed benchmark (
            <strong className="font-mono text-[#D12E47]">
              {summary.benchmarkExceedanceCount} / {summary.comparableBenchmarkCount}
            </strong>{' '}
            comparable segments) indicates an engineering alignment gap — never a legal speeding
            violation.
          </p>
          <p>
            Legal limit status is evaluated strictly where field IRC:67 signage is verified (
            <strong className="font-mono text-[#452637]">
              {summary.confirmedLegalExceedanceCount} / {summary.legalComparableCount}
            </strong>{' '}
            verified-signage segments; {summary.missingPostedLimitCount} segments lack confirmed
            signs).
          </p>
          <p className="border-t border-[#E3A7AF]/50 pt-3 text-[13px] text-[#8F6074]">
            Preliminary safe-speed benchmarks represent road-environment alignment targets derived
            from curvature, junction density, and frontage exposure. Official regulatory enforcement
            requires gazetted and field-verified posted limits.
          </p>
        </div>
      ),
    });
  };

  return (
    <div className="space-y-8">
      {/* 1. Unboxed Text-Tab Road Context Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3A7AF]/55 pb-2.5">
        <div role="tablist" aria-label="Filter by road environment" className="flex flex-wrap items-center gap-5">
          {SPEED_CONTEXT_FILTERS.map((f) => {
            const active = contextFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setAnalyticsContextFilter(f.id)}
                className={`relative pb-2 text-[13.5px] font-semibold transition-colors cursor-pointer ${
                  active ? 'text-[#B83F59]' : 'text-[#6E4458] hover:text-[#452637]'
                }`}
              >
                {f.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[11px] h-[2.5px] rounded-full bg-[#B83F59]" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-[12.5px] tabular-nums">
          <span className="text-[#6E4458]">
            <strong className="font-mono text-[#452637]">
              {effectiveSegments.length} / {analytics.segments.length}
            </strong>{' '}
            segments{activeBucket ? ` · ${activeBucket.label}` : ''}
          </span>
          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                setSelectedBucketIdx(null);
                resetAnalyticsFilters();
              }}
              className="st-focus-ring inline-flex items-center gap-1 text-[12px] font-semibold text-[#B83F59] hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Dominant Centerpiece: Precision Speed Engineering Instrument */}
      <SignatureSpeedProfile
        analytics={analytics}
        segments={effectiveSegments}
        heightClass="h-[320px] sm:h-[365px]"
      />

      {/* 3. Unboxed Asymmetric Lower Studio: Zero-Rectangle Differential Distribution + Calibrated Speed Readings */}
      <section className="grid grid-cols-1 gap-8 border-t border-[#E3A7AF]/60 pt-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-editorial text-[20px] font-semibold text-[#452637]">
                Speed Differential Distribution
              </h3>
              <p className="text-[12.5px] text-[#8F6074]">
                Operating V85 minus Safe-Speed Benchmark · Click a bar to pin band
              </p>
            </div>
            <div className="flex items-center gap-2 text-[12.5px] tabular-nums">
              {inspectedBucket ? (
                <>
                  <span className="font-mono font-semibold text-[#452637]">
                    {inspectedBucket.label} · {inspectedBucket.count} segs
                  </span>
                  {inspectedBucket.count > 0 && (
                    <LocateMapButton
                      compact
                      label="Locate Band"
                      onClick={() => handleLocateBucketOnMap(inspectedBucket)}
                    />
                  )}
                  {selectedBucketIdx !== null && (
                    <button
                      type="button"
                      onClick={() => setSelectedBucketIdx(null)}
                      className="text-[12px] font-semibold text-[#B83F59] hover:underline cursor-pointer"
                    >
                      All
                    </button>
                  )}
                </>
              ) : (
                <span className="font-mono text-[12px] text-[#8F6074]">
                  {summary.benchmarkExceedanceCount}/{summary.comparableBenchmarkCount} exceed
                </span>
              )}
            </div>
          </div>

          <div className="rounded-[14px] bg-[#FFFDFB] px-4 pt-3 pb-2 ring-1 ring-[#E3A7AF]/50">
            <PrecisionBarChart
              data={diffBuckets}
              valueKey="count"
              labelKey="label"
              getColor={(entry) => TONE_COLORS[entry.tone] || '#FFB547'}
              selectedIndex={selectedBucketIdx}
              hoveredIndex={hoveredBucketIdx}
              onHoverIndex={setHoveredBucketIdx}
              onSelectIndex={(idx) =>
                setSelectedBucketIdx((prev) => (prev === idx ? null : idx))
              }
              height={196}
              ariaLabel="Speed differential distribution across corridor segments"
            />
          </div>
        </div>

        <div className="lg:col-span-5 lg:border-l lg:border-[#E3A7AF]/55 lg:pl-7 divide-y divide-[#E3A7AF]/45 tabular-nums">
          <div className="pb-4">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074]">
              Exceed Safe-Speed Benchmark
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-[28px] font-semibold leading-none text-[#D12E47]">
                {summary.benchmarkExceedanceCount}
              </span>
              <span className="font-mono text-[14px] text-[#8F6074]">
                / {summary.comparableBenchmarkCount} comparable segments
              </span>
            </div>
          </div>

          <div className="py-4">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074]">
              Verified Posted Limits (IRC:67)
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-[28px] font-semibold leading-none text-[#452637]">
                {summary.postedLimitCoveragePct}%
              </span>
              <span className="font-mono text-[13px] text-[#8F6074]">
                ({summary.verifiedPostedLimitCount}/{summary.segmentCount} signs confirmed)
              </span>
            </div>
          </div>

          <div className="pt-4">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074]">
              Mean Corridor Differential
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`font-mono text-[28px] font-semibold leading-none ${
                  summary.avgBenchmarkDifferentialKmh > 0 ? 'text-[#D12E47]' : 'text-[#0E7A56]'
                }`}
              >
                {summary.avgBenchmarkDifferentialKmh !== null
                  ? `${summary.avgBenchmarkDifferentialKmh > 0 ? '+' : ''}${summary.avgBenchmarkDifferentialKmh}`
                  : '—'}
              </span>
              <span className="font-mono text-[13px] text-[#8F6074]">
                km/h · {summary.avgOperatingSpeedKmh ?? '—'} op vs {summary.avgPreliminaryBenchmarkKmh ?? '—'} bench
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Secondary Instruments Shifted into Hanging Engineering Tabs */}
      <section
        aria-label="Speed analysis detail sheets"
        className="border-t border-[#E3A7AF]/60 pt-5 flex flex-wrap items-center gap-3"
      >
        {inspectedSegment && (
          <HangingDetailTab
            title="Speed Sources & Guidance"
            meta={`Seg ${inspectedSegment.segmentNumber}`}
            active={detailPanel?.id === `speed-sources-${inspectedSegment.id}`}
            onClick={openSourcesSheet}
          />
        )}
        <HangingDetailTab
          title="Posted Coverage & Zones"
          meta={`${safetyZoneSummaries.length} zones`}
          active={detailPanel?.id === 'speed-coverage-zones'}
          onClick={openCoverageZonesSheet}
        />
        <HangingDetailTab
          title="Road Context Comparison"
          meta={`${roadContextComparisons.length} contexts`}
          active={detailPanel?.id === 'speed-context-comparison'}
          onClick={openContextComparisonSheet}
        />
        <HangingDetailTab
          title="Speed Transitions"
          meta={`${speedTransitions.length} steps`}
          active={detailPanel?.id === 'speed-transitions'}
          onClick={openTransitionsSheet}
        />
        <HangingDetailTab
          title="Segment Speed Register"
          meta={`${effectiveSegments.length} rows`}
          active={detailPanel?.id === 'speed-audit-register'}
          onClick={openAuditRegisterSheet}
        />
        <HangingDetailTab
          title="Benchmark Methodology"
          active={detailPanel?.id === 'speed-legal-vs-benchmark'}
          onClick={openLegalBenchmarkSheet}
        />
      </section>
    </div>
  );
}
