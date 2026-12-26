import React, { useEffect, useMemo, useState } from 'react';
import { EyeOff, Navigation, Search, X } from 'lucide-react';
import { EXACT_EMPTY_MESSAGES } from '../../../adapters/analyticsAdapter.js';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useAnalyticsStudio } from '../AnalyticsContext.jsx';
import { NightSightVisibilityDiagram } from '../AnalyticsGraphics.jsx';
import {
  DaylightHorizonSlider,
  HangingDetailTab,
  InspectLensButton,
  LocateMapButton,
  SegmentNavArrows,
  UploadEvidenceButton,
} from '../AnalyticsControls.jsx';

const TIME_MODES = [
  { id: 'day', label: 'Day', perceptionReactionSec: 2.5, frictionCoeff: 0.35 },
  { id: 'twilight', label: 'Twilight', perceptionReactionSec: 2.75, frictionCoeff: 0.32 },
  { id: 'night', label: 'Night', perceptionReactionSec: 3.0, frictionCoeff: 0.3 },
];

const CANDIDATE_FILTERS = [
  { id: 'all', label: 'All Candidates' },
  { id: 'curve', label: 'Sharp Curve (≥18°)' },
  { id: 'vru', label: 'High VRU' },
  { id: 'sign', label: 'Unverified Sign' },
];

const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];

// Standard IRC:73 / AASHTO Stopping Sight Distance (m) = 0.278 * V * t + V^2 / (254 * f)
function computeIrcRequiredSsdMeters(speedKmh, reactionSec, friction) {
  if (!Number.isFinite(speedKmh) || speedKmh <= 0) return null;
  const dReaction = 0.278 * speedKmh * reactionSec;
  const dBraking = (speedKmh * speedKmh) / (254 * friction);
  return Math.round(dReaction + dBraking);
}

// Computes mean relative luminance pixel proxy (0..100%) strictly labelled Preliminary Proxy — NOT measured lux
function computeImageBrightnessProxy(objectUrl, onReady) {
  const img = new window.Image();
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      const w = 64;
      const h = 48;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return onReady(null);
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      let sum = 0;
      const pixels = w * h;
      for (let i = 0; i < data.length; i += 4) {
        sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      }
      onReady(Math.round((sum / pixels / 255) * 100));
    } catch {
      onReady(null);
    }
  };
  img.onerror = () => onReady(null);
  img.src = objectUrl;
}

/**
 * Stateful sheet for paired daytime & nighttime road photographs.
 * Runs live inside the separately opening suspended detail panel.
 */
function NightSightPhotoSheet({ corridorId, corridorCode, activeSegment, backendLive }) {
  const [dayImagePreview, setDayImagePreview] = useState(null);
  const [nightImagePreview, setNightImagePreview] = useState(null);
  const [dayBrightnessProxy, setDayBrightnessProxy] = useState(null);
  const [nightBrightnessProxy, setNightBrightnessProxy] = useState(null);
  const [imageError, setImageError] = useState(null);

  useEffect(() => {
    return () => {
      if (dayImagePreview) URL.revokeObjectURL(dayImagePreview);
      if (nightImagePreview) URL.revokeObjectURL(nightImagePreview);
    };
  }, [dayImagePreview, nightImagePreview]);

  const handlePairedImageUpload = async (slot, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageError(null);

    if (!ALLOWED_IMAGE_MIMES.includes(file.type)) {
      setImageError('Upload JPEG, PNG, or WebP road photographs only.');
      e.target.value = '';
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setImageError('Image exceeds 8 MB maximum size.');
      e.target.value = '';
      return;
    }

    const url = URL.createObjectURL(file);
    if (slot === 'day') {
      if (dayImagePreview) URL.revokeObjectURL(dayImagePreview);
      setDayImagePreview(url);
      computeImageBrightnessProxy(url, setDayBrightnessProxy);
    } else {
      if (nightImagePreview) URL.revokeObjectURL(nightImagePreview);
      setNightImagePreview(url);
      computeImageBrightnessProxy(url, setNightBrightnessProxy);
    }

    if (backendLive && isValidMongoObjectId(corridorId)) {
      const fd = new FormData();
      fd.append('image', file);
      fd.append('corridorId', corridorId);
      if (activeSegment && isValidMongoObjectId(activeSegment.id)) {
        fd.append('segmentId', activeSegment.id);
      }
      fd.append('lightingContext', slot === 'day' ? 'DAYTIME' : 'NIGHTTIME');
      fd.append('notes', `NightSight ${slot} visibility image (${file.name})`);
      const res = await speedtwinApi.nightSight.analyzeImage(fd);
      if (!res.ok) {
        setImageError(
          res.error || 'Backend visibility image upload failed (sign in as Engineer if required).'
        );
      }
    }
    e.target.value = '';
  };

  const handleClearImage = (slot) => {
    if (slot === 'day') {
      if (dayImagePreview) URL.revokeObjectURL(dayImagePreview);
      setDayImagePreview(null);
      setDayBrightnessProxy(null);
    } else {
      if (nightImagePreview) URL.revokeObjectURL(nightImagePreview);
      setNightImagePreview(null);
      setNightBrightnessProxy(null);
    }
  };

  return (
    <div className="space-y-4 text-[13px] leading-relaxed text-[#452637]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C6CCE3]/70 pb-2.5">
        <span className="text-[12.5px] text-[#52608C]">
          {activeSegment
            ? `Active chainage: Seg ${activeSegment.segmentNumber} (${activeSegment.startKm.toFixed(2)}–${activeSegment.endKm.toFixed(2)} km)`
            : `Corridor ${corridorCode}`}
        </span>
        <span className="font-mono text-[11px] font-semibold text-[#92400E] uppercase tracking-wide">
          Preliminary Proxy · Not Lux
        </span>
      </div>

      <p className="text-[13px] text-[#6E4458]">
        Compare daytime and nighttime frames from the same chainage for relative pixel luminance
        drop. Always verify pavement illumination with a calibrated lux meter.
      </p>

      {imageError && (
        <div className="border-l-2 border-[#D12E47] bg-[#FFF1F2] px-3 py-2 text-[12.5px] text-[#D12E47]">
          {imageError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[
          {
            slot: 'day',
            title: 'Daytime Frame',
            preview: dayImagePreview,
            proxy: dayBrightnessProxy,
            uploadLabel: 'Upload Daytime',
            prominent: false,
          },
          {
            slot: 'night',
            title: 'Nighttime Frame',
            preview: nightImagePreview,
            proxy: nightBrightnessProxy,
            uploadLabel: 'Upload Nighttime',
            prominent: true,
          },
        ].map((card) => (
          <div
            key={card.slot}
            className="space-y-2.5 border-t border-[#C6CCE3]/80 pt-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-[#374578]">
                {card.title}
              </span>
              <span className="font-mono text-[11.5px] font-semibold text-[#52608C] tabular-nums">
                {card.proxy !== null ? `Proxy ${card.proxy}%` : 'Awaiting frame'}
              </span>
            </div>

            {card.preview ? (
              <div className="space-y-2">
                <div className="relative">
                  <img
                    src={card.preview}
                    alt={`${card.title} road photo`}
                    className="h-32 w-full rounded-[8px] object-cover border border-[#C6CCE3]"
                  />
                  <button
                    type="button"
                    onClick={() => handleClearImage(card.slot)}
                    aria-label={`Remove ${card.title}`}
                    className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#273152]/85 text-[#FFFDFB] hover:bg-[#273152] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                <UploadEvidenceButton
                  label={`Replace ${card.slot} photo`}
                  onChange={(e) => handlePairedImageUpload(card.slot, e)}
                  tone="twilight"
                  className="w-full justify-center"
                />
              </div>
            ) : (
              <div className="flex h-32 flex-col items-center justify-center gap-2.5 rounded-[10px] border border-dashed border-[#B5BEDB] bg-[#F8F9FD] px-3 text-center">
                <span className="text-[11.5px] text-[#52608C]">
                  JPEG, PNG or WebP · max 8 MB
                </span>
                <UploadEvidenceButton
                  label={card.uploadLabel}
                  onChange={(e) => handlePairedImageUpload(card.slot, e)}
                  tone="twilight"
                  prominent={card.prominent}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {dayBrightnessProxy !== null && nightBrightnessProxy !== null && (
        <div className="border-t border-[#C6CCE3] pt-3 font-mono text-[12.5px] text-[#374578] tabular-nums">
          Relative pixel luminance proxy: <strong>Day {dayBrightnessProxy}%</strong> vs{' '}
          <strong>Night {nightBrightnessProxy}%</strong> (uncalibrated image proxy only).
        </div>
      )}
    </div>
  );
}

export default function NightSightSection({ analytics, filteredSegments }) {
  const { nightSight, corridor } = analytics;
  const backendLive = isBackendConfigured();
  const nightScenarioMode = useAppStore((s) => s.analytics.nightScenarioMode);
  const setAnalyticsNightScenarioMode = useAppStore((s) => s.setAnalyticsNightScenarioMode);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const setActiveNavSection = useAppStore((s) => s.setActiveNavSection);
  const setNavigationNightCaution = useAppStore((s) => s.setNavigationNightCaution);
  const { locateOnMap, openDetailPanel, detailPanel } = useAnalyticsStudio();

  const [timeOfDay, setTimeOfDay] = useState('night');
  const [measuredSsdInput, setMeasuredSsdInput] = useState('');
  const [liveNightContext, setLiveNightContext] = useState(null);
  const [liveDayNightCompare, setLiveDayNightCompare] = useState(null);
  const [historicalWeather, setHistoricalWeather] = useState(null);
  const [candidateFilter, setCandidateFilter] = useState('all');
  const [candidateQuery, setCandidateQuery] = useState('');

  const isHypothetical = nightScenarioMode === 'hypothetical';
  const activeTimeSpec = TIME_MODES.find((m) => m.id === timeOfDay) || TIME_MODES[2];

  const navigableSegments = useMemo(() => {
    if (nightSight.candidateSegments?.length > 0) return nightSight.candidateSegments;
    return filteredSegments.length > 0 ? filteredSegments : analytics.segments;
  }, [nightSight.candidateSegments, filteredSegments, analytics.segments]);

  const activeSegment = useMemo(() => {
    if (selectedSegmentId) {
      const found = analytics.segments.find((s) => s.id === selectedSegmentId);
      if (found) return found;
    }
    return navigableSegments[0] || null;
  }, [selectedSegmentId, analytics.segments, navigableSegments]);

  const activeIdx = useMemo(() => {
    if (!activeSegment) return -1;
    return navigableSegments.findIndex((s) => s.id === activeSegment.id);
  }, [navigableSegments, activeSegment]);

  useEffect(() => {
    if (!backendLive) return;
    let active = true;
    const center = corridor.centerGps || [79.546, 11.926];
    Promise.all([
      speedtwinApi.nightSight.context({ lat: center[1], lng: center[0], corridorId: corridor.id }),
      speedtwinApi.v11Phase2.historicalWeather(corridor.slug || corridor.id),
    ]).then(([ctxRes, wxRes]) => {
      if (!active) return;
      if (ctxRes.ok) setLiveNightContext(ctxRes.data);
      if (wxRes.ok && wxRes.data) setHistoricalWeather(wxRes.data.weather || wxRes.data);
    });
    return () => {
      active = false;
    };
  }, [backendLive, corridor.id, corridor.slug]);

  useEffect(() => {
    if (!backendLive || !activeSegment || !isValidMongoObjectId(activeSegment.id)) return;
    let active = true;
    speedtwinApi.nightSight.dayNightCompare(activeSegment.id).then((res) => {
      if (active && res.ok) setLiveDayNightCompare(res.data?.comparison || null);
    });
    return () => {
      active = false;
    };
  }, [backendLive, activeSegment?.id]);

  const referenceSpeedKmh =
    activeSegment?.operatingSpeedKmh || activeSegment?.preliminaryBenchmarkKmh || 60;
  const requiredSsdM = computeIrcRequiredSsdMeters(
    referenceSpeedKmh,
    activeTimeSpec.perceptionReactionSec,
    activeTimeSpec.frictionCoeff
  );
  const dayRequiredSsdM = computeIrcRequiredSsdMeters(referenceSpeedKmh, 2.5, 0.35);
  const nightRequiredSsdM = computeIrcRequiredSsdMeters(referenceSpeedKmh, 3.0, 0.3);
  const measuredSsdNum =
    measuredSsdInput.trim() !== '' && Number.isFinite(Number(measuredSsdInput))
      ? Number(measuredSsdInput)
      : null;

  const visibleCandidates = useMemo(() => {
    const q = candidateQuery.trim().toLowerCase();
    return (nightSight.candidateSegments || []).filter((seg) => {
      if (candidateFilter === 'curve' && (seg.curvatureDeg || 0) < 18) return false;
      if (candidateFilter === 'vru' && (seg.vruRisk || 0) < 60) return false;
      if (candidateFilter === 'sign' && seg.postedLimitVerified) return false;
      if (q) {
        const hay = `seg ${seg.segmentNumber} ${seg.roadContext} ${(seg.nightAttentionReasons || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [nightSight.candidateSegments, candidateFilter, candidateQuery]);

  const handleEnableLiveDriveNightCaution = () => {
    setNavigationNightCaution(true);
    setActiveNavSection('live');
  };

  const handleLocateAllCandidates = () => {
    const ids = visibleCandidates.map((s) => s.id);
    locateOnMap({
      segmentIds: ids.length > 0 ? ids : undefined,
      visualMode: 'night',
      title: 'Night-Attention Candidates',
      contextNote: `${ids.length} stretches flagged by geometry, VRU frontage, or unverified signage`,
    });
  };

  const handleLocateSegment = (seg) => {
    if (!seg) return;
    setAnalyticsSelectedSegment(seg.id, { focusMap: false });
    locateOnMap({
      segmentId: seg.id,
      visualMode: 'night',
      title: `NightSight · Seg ${seg.segmentNumber}`,
      contextNote: `${seg.roadContext} · ${seg.startKm.toFixed(2)}–${seg.endKm.toFixed(2)} km · Curve ${seg.curvatureDeg}°`,
    });
  };

  const handleStepSegment = (delta) => {
    if (navigableSegments.length === 0) return;
    const base = activeIdx >= 0 ? activeIdx : 0;
    const nextIdx = Math.max(0, Math.min(navigableSegments.length - 1, base + delta));
    setAnalyticsSelectedSegment(navigableSegments[nextIdx].id, { focusMap: false });
  };

  const openCandidateDetailPanel = (seg) => {
    setAnalyticsSelectedSegment(seg.id, { focusMap: false });
    const segRefSpeed = seg.operatingSpeedKmh || seg.preliminaryBenchmarkKmh || 60;
    const segNightSsd = computeIrcRequiredSsdMeters(segRefSpeed, 3.0, 0.3);
    openDetailPanel({
      id: `nightsight-cand-${seg.id}`,
      eyebrow: `NightSight · Segment ${seg.segmentNumber}`,
      title: `${seg.roadContext} (${seg.startKm.toFixed(2)}–${seg.endKm.toFixed(2)} km)`,
      subtitle: `After-dusk screening · Night IRC SSD ${segNightSsd} m at ${segRefSpeed} km/h`,
      tone: 'twilight',
      content: (
        <div className="space-y-4 text-[13.5px] leading-relaxed text-[#6E4458]">
          <div className="grid grid-cols-3 divide-x divide-[#C6CCE3]/70 border-y border-[#C6CCE3]/70 py-2.5 font-mono text-[12px] tabular-nums">
            <div className="pr-3">
              <div className="font-sans text-[11px] text-[#52608C]">Curvature</div>
              <div className="mt-0.5 text-[15px] font-semibold text-[#374578]">{seg.curvatureDeg}°</div>
            </div>
            <div className="px-3">
              <div className="font-sans text-[11px] text-[#52608C]">VRU Score</div>
              <div className="mt-0.5 text-[15px] font-semibold text-[#374578]">{seg.vruRisk ?? '—'}</div>
            </div>
            <div className="pl-3">
              <div className="font-sans text-[11px] text-[#52608C]">Night SSD</div>
              <div className="mt-0.5 text-[15px] font-semibold text-[#374578]">{segNightSsd} m</div>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52608C]">
              Why Flagged for After-Dusk Audit
            </div>
            <ul className="mt-2 space-y-1.5 text-[#452637]">
              {(seg.nightAttentionReasons || []).map((reason, i) => (
                <li key={`${seg.id}-detail-r-${i}`} className="flex items-start gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#374578]" />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-[#C6CCE3]/70 pt-3.5 text-[12.5px] text-[#374578]">
            <div className="font-semibold">
              {isHypothetical ? 'Active Hypothetical Audit Checklist' : 'Recommended Field Night Audit'}
            </div>
            <ul className="mt-1.5 space-y-1 list-disc pl-4 text-[#52608C]">
              <li>Verify IRC:67 retroreflective speed &amp; curve chevron sheeting under dipped beams.</li>
              <li>Measure physical line-of-sight distance on curve approach and compare to {segNightSsd} m.</li>
              <li>Log lux readings &amp; pedestrian edge delineation at village/school frontage.</li>
            </ul>
          </div>
        </div>
      ),
      footer: (
        <LocateMapButton
          label={`Locate Segment ${seg.segmentNumber} on Night Map`}
          tone="twilight"
          active
          onClick={() => handleLocateSegment(seg)}
          className="w-full justify-center"
        />
      ),
    });
  };

  const openPhotoCheckPanel = () => {
    openDetailPanel({
      id: 'nightsight-photo-check',
      eyebrow: 'NightSight · Field Imagery Proxy',
      title: 'Paired Day / Night Photo Check',
      subtitle: 'Relative pixel luminance comparison at the same chainage (not calibrated lux)',
      tone: 'twilight',
      wide: true,
      content: (
        <NightSightPhotoSheet
          corridorId={corridor.id}
          corridorCode={corridor.code}
          activeSegment={activeSegment}
          backendLive={backendLive}
        />
      ),
    });
  };

  const openTelemetryPanel = () => {
    openDetailPanel({
      id: 'nightsight-telemetry-status',
      eyebrow: 'NightSight · External Telemetry',
      title: 'Night Telemetry & Feed Availability',
      subtitle: liveNightContext?.solar
        ? 'Live NOAA solar & Open-Meteo connected; field lighting sensors remain unmeasured'
        : 'Unavailable external lighting, retroreflectivity & glare feeds',
      tone: 'twilight',
      content: (
        <div className="divide-y divide-[#C6CCE3]/60">
          {liveNightContext?.solar && (
            <div className="pb-3 text-[12.5px] text-[#374578] tabular-nums">
              <div className="font-semibold">Live Environmental Context</div>
              <p className="mt-1 text-[#52608C]">
                NOAA Solar: <strong className="text-[#374578]">{liveNightContext.solar.actualCondition}</strong>{' '}
                (Sunrise {liveNightContext.solar.sunriseLocal || '--'} · Sunset{' '}
                {liveNightContext.solar.sunsetLocal || '--'})
                {liveNightContext.weather?.available && (
                  <>
                    {' · '}Weather: <strong className="text-[#374578]">{liveNightContext.weather.conditionLabel}</strong>
                    {liveNightContext.weather.atmosphericVisibilityMetres != null
                      ? ` · Atm. Vis ${Math.round(liveNightContext.weather.atmosphericVisibilityMetres)} m (Met., Not SSD)`
                      : ''}
                  </>
                )}
              </p>
            </div>
          )}
          {historicalWeather && (
            <div className="py-3 text-[12.5px] text-[#374578] tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Phase 2 Historical Night Weather Archive</span>
                <span className="font-mono text-[10.5px] text-[#52608C]">
                  {historicalWeather.provenance || 'METEOROLOGICAL_REANALYSIS_MODEL'}
                </span>
              </div>
              <p className="mt-1 text-[#52608C]">
                {historicalWeather.summary?.rainyNightHours != null
                  ? `Rainy night hours analysed: ${historicalWeather.summary.rainyNightHours} · Mean visibility: ${historicalWeather.summary.meanVisibilityMetres ?? '—'} m (Meteorological reanalysis — not field SSD).`
                  : 'Open-Meteo Tamil Nadu historical archive synced for night-visibility inspection planning (not a substitute for field SSD/lux audits).'}
              </p>
            </div>
          )}
          {(nightSight.unavailableTelemetry || []).map((item) => (
            <div key={item.id} className="py-3 first:pt-0">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-semibold text-[#452637]">{item.label}</span>
                <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#52608C]">
                  <EyeOff className="h-3 w-3" />
                  {item.status}
                </span>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#6E4458]">{item.detail}</p>
            </div>
          ))}
        </div>
      ),
    });
  };

  const unavailableFeedsCount = nightSight.unavailableTelemetry?.length || 0;

  return (
    <div className="space-y-8">
      {/* 1. Unboxed Twilight Visibility Header & Daylight Horizon Instrument */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#C6CCE3]/80 pb-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-[#374578]">
              <span>NightSight · Visibility &amp; Stopping Sight Distance</span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="mt-1.5 font-editorial text-[26px] font-semibold leading-tight text-[#452637]">
              Headlight Reach &amp; After-Dusk Screening ·{' '}
              <span className="font-sign tracking-wide text-[#374578]">{corridor.code}</span>
            </h2>

            {liveNightContext?.solar && (
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#374578] tabular-nums">
                <span>
                  NOAA Solar: <strong>{liveNightContext.solar.actualCondition}</strong> (Sunrise{' '}
                  {liveNightContext.solar.sunriseLocal || '--'} · Sunset{' '}
                  {liveNightContext.solar.sunsetLocal || '--'})
                </span>
                {liveNightContext.weather?.available && (
                  <span>
                    Weather: <strong>{liveNightContext.weather.conditionLabel}</strong> · Atm. Vis{' '}
                    {liveNightContext.weather.atmosphericVisibilityMetres != null
                      ? `${Math.round(liveNightContext.weather.atmosphericVisibilityMetres)} m (Met., Not SSD)`
                      : 'Unavailable'}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <DaylightHorizonSlider value={timeOfDay} onChange={setTimeOfDay} />
          </div>
        </div>

        {/* Clean Unboxed Action & Checklist Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-5">
            {[
              { id: 'actual', label: 'Actual Corridor Data' },
              { id: 'hypothetical', label: 'Field Audit Checklist' },
            ].map((mode) => {
              const active = nightScenarioMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAnalyticsNightScenarioMode(mode.id)}
                  className={`st-focus-ring border-b-2 pb-1 text-[13px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[#374578] text-[#374578]'
                      : 'border-transparent text-[#6E4458] hover:text-[#374578]'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LocateMapButton
              label="Locate Candidates"
              tone="twilight"
              compact
              onClick={handleLocateAllCandidates}
            />
            <button
              type="button"
              onClick={handleEnableLiveDriveNightCaution}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-[9px] border border-[#374578] bg-[#374578] px-3 py-1.5 text-[12px] font-semibold text-[#FFFDFB] hover:bg-[#2A3560] cursor-pointer"
            >
              <Navigation className="h-3.5 w-3.5 text-[#F5D9A6]" />
              <span>Live Drive Caution</span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. Dominant Centerpiece: Illustrated Sight-Distance Headlight Beam Diagram + SSD Calibration Strip */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-editorial text-[20px] font-semibold text-[#452637]">
              Stopping Sight Distance Envelope ·{' '}
              <span className="font-mono text-[16px] text-[#374578]">
                {activeSegment ? `Seg ${activeSegment.segmentNumber}` : corridor.code}
              </span>
            </h3>
            <p className="mt-0.5 text-[12.5px] text-[#52608C] tabular-nums">
              {activeSegment
                ? `${activeSegment.roadContext} (${activeSegment.startKm.toFixed(2)}–${activeSegment.endKm.toFixed(2)} km) · `
                : ''}
              IRC:73 {activeTimeSpec.label} (t = {activeTimeSpec.perceptionReactionSec}s, f ={' '}
              {activeTimeSpec.frictionCoeff}, ref {referenceSpeedKmh} km/h)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentNavArrows
              onPrev={() => handleStepSegment(-1)}
              onNext={() => handleStepSegment(1)}
              disablePrev={activeIdx <= 0}
              disableNext={activeIdx < 0 || activeIdx >= navigableSegments.length - 1}
              label={
                activeIdx >= 0 ? `${activeIdx + 1} / ${navigableSegments.length}` : undefined
              }
            />
            {activeSegment && (
              <LocateMapButton
                label="Locate Segment"
                tone="twilight"
                compact
                onClick={() => handleLocateSegment(activeSegment)}
              />
            )}
          </div>
        </div>

        <NightSightVisibilityDiagram
          timeOfDay={timeOfDay}
          requiredSsdM={requiredSsdM || 90}
          measuredSsdM={measuredSsdNum}
          referenceSpeedKmh={referenceSpeedKmh}
        />

        {/* Hairline-Separated 3-Column SSD Instrument Strip */}
        <div className="grid grid-cols-1 divide-y divide-[#C6CCE3]/70 border-y border-[#C6CCE3]/80 md:grid-cols-3 md:divide-x md:divide-y-0 tabular-nums">
          <div className="py-4 md:pr-6">
            <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#52608C]">
              IRC Required SSD ({activeTimeSpec.label})
            </div>
            <div className="mt-1.5 font-mono text-[28px] font-semibold leading-none text-[#374578]">
              {requiredSsdM} <span className="text-[14px] font-normal text-[#6E7AA3]">m</span>
            </div>
            <div className="mt-1 text-[12px] text-[#6E4458]">
              At {referenceSpeedKmh} km/h reference speed
            </div>
          </div>

          <div className="py-4 md:px-6">
            <label
              htmlFor="nightsight-measured-ssd"
              className="block text-[11px] font-semibold uppercase tracking-[0.07em] text-[#B83F59]"
            >
              Measured Field Sight Distance
            </label>
            <div className="mt-1.5 flex items-baseline gap-2 border-b border-[#B5BEDB] pb-1 focus-within:border-[#374578]">
              <input
                id="nightsight-measured-ssd"
                type="number"
                min={10}
                max={500}
                value={measuredSsdInput}
                onChange={(e) => setMeasuredSsdInput(e.target.value)}
                placeholder="Enter field survey…"
                className="w-full bg-transparent font-mono text-[19px] font-semibold text-[#452637] placeholder-[#8E99BA] outline-none"
              />
              <span className="font-mono text-[13px] font-medium text-[#52608C]">m</span>
            </div>
            <div
              className={`mt-1.5 text-[12px] font-medium ${
                measuredSsdNum === null
                  ? 'text-[#6E4458]'
                  : measuredSsdNum < requiredSsdM
                    ? 'text-[#D12E47]'
                    : 'text-[#0E7A56]'
              }`}
            >
              {measuredSsdNum === null
                ? 'Requires physical laser or wheel survey'
                : measuredSsdNum < requiredSsdM
                  ? `Deficit: ${requiredSsdM - measuredSsdNum} m below required SSD`
                  : `Margin: +${measuredSsdNum - requiredSsdM} m above required SSD`}
            </div>
          </div>

          <div className="py-4 md:pl-6">
            <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#52608C]">
              Day → Night SSD Penalty
            </div>
            <div className="mt-1.5 font-mono text-[28px] font-semibold leading-none text-[#452637]">
              +{nightRequiredSsdM - dayRequiredSsdM}{' '}
              <span className="text-[14px] font-normal text-[#8F6074]">m</span>
            </div>
            <div className="mt-1 text-[12px] text-[#6E4458]">
              Day {dayRequiredSsdM} m → Night {nightRequiredSsdM} m
              {liveDayNightCompare?.scenarios?.NIGHTTIME?.requiredStoppingDistanceM
                ? ` · API ${liveDayNightCompare.scenarios.NIGHTTIME.requiredStoppingDistanceM} m`
                : ''}
            </div>
          </div>
        </div>

        {/* Single Quiet Scientific Guardrail Line */}
        <p className="text-[12.5px] leading-relaxed text-[#52608C]">
          <strong className="font-semibold text-[#374578]">
            {EXACT_EMPTY_MESSAGES.LIGHTING_DISCLAIMER}
          </strong>{' '}
          Atmospheric Visibility ≠ Stopping Sight Distance: meteorological range never measures
          headlight reach, vertical crest occlusion, or oncoming glare.
        </p>
      </section>

      {/* 3. Unboxed After-Dusk Inspection Candidates Register */}
      <section className="space-y-4 border-t border-[#C6CCE3]/80 pt-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-editorial text-[20px] font-semibold text-[#452637]">
              After-Dusk Inspection Candidates
            </h3>
            <p className="mt-0.5 text-[12.5px] text-[#52608C] tabular-nums">
              {visibleCandidates.length} of {nightSight.candidateSegments.length} stretches flagged
              for night geometry, pedestrian frontage, or signage verification
            </p>
          </div>
          {isHypothetical && (
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#374578]">
              Field Audit Checklist Active
            </span>
          )}
        </div>

        {/* Unboxed Filter Underline Tabs + Quiet Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C6CCE3]/70 pb-2">
          <div className="flex flex-wrap items-center gap-4">
            {CANDIDATE_FILTERS.map((f) => {
              const active = candidateFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCandidateFilter(f.id)}
                  className={`st-focus-ring border-b-2 pb-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[#374578] text-[#374578]'
                      : 'border-transparent text-[#6E4458] hover:text-[#374578]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[200px]">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7AA3]" />
            <input
              type="search"
              value={candidateQuery}
              onChange={(e) => setCandidateQuery(e.target.value)}
              placeholder="Search segment or road…"
              aria-label="Search night inspection candidates"
              className="w-full border-b border-[#C6CCE3] bg-transparent py-1 pl-7 pr-2 text-[12.5px] text-[#452637] placeholder-[#8C97B8] focus:border-[#374578] focus:outline-none"
            />
          </div>
        </div>

        {/* Clean Unboxed Candidate Rows */}
        <div className="divide-y divide-[#C6CCE3]/55">
          {visibleCandidates.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-[#52608C]">
              No night-attention stretches match this filter on {corridor.code}.
            </div>
          ) : (
            visibleCandidates.map((seg) => {
              const isOpen = detailPanel?.id === `nightsight-cand-${seg.id}`;
              const isActive = activeSegment?.id === seg.id;
              return (
                <div
                  key={seg.id}
                  onClick={() => setAnalyticsSelectedSegment(seg.id, { focusMap: false })}
                  className={`flex flex-wrap items-center justify-between gap-3 py-3 px-2 transition-colors cursor-pointer ${
                    isOpen || isActive ? 'bg-[#E9EEFA]/75' : 'hover:bg-[#EEF1FA]/55'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2.5 tabular-nums">
                      <span className="font-mono text-[13.5px] font-semibold text-[#374578]">
                        Seg {seg.segmentNumber}
                      </span>
                      <span className="font-mono text-[11.5px] text-[#6E7AA3]">
                        {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                      </span>
                      <span className="text-[13.5px] font-medium text-[#452637]">
                        {seg.roadContext}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-[#6E4458]">
                      {(seg.nightAttentionReasons || [])[0] || 'Geometric & frontage review'}
                    </div>
                  </div>

                  <div className="hidden md:flex items-center gap-3 font-mono text-[12px] text-[#52608C] tabular-nums">
                    <span>VRU {seg.vruRisk ?? '—'}</span>
                    <span className="text-[#B5BEDB]">·</span>
                    <span>{seg.curvatureDeg}°</span>
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <InspectLensButton
                      label="Audit"
                      tone="twilight"
                      compact
                      active={isOpen}
                      onClick={() => openCandidateDetailPanel(seg)}
                    />
                    <LocateMapButton
                      label="Locate"
                      tone="twilight"
                      compact
                      onClick={() => handleLocateSegment(seg)}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 4. Hanging Engineering Tabs for Secondary Evidence & Telemetry */}
      <footer className="border-t border-[#C6CCE3]/80 pt-3">
        <div className="flex flex-wrap items-center gap-3">
          <HangingDetailTab
            title="Paired Day / Night Photo Check"
            meta="Relative luminance proxy"
            tone="twilight"
            active={detailPanel?.id === 'nightsight-photo-check'}
            onClick={openPhotoCheckPanel}
          />
          <HangingDetailTab
            title="External Night Telemetry Status"
            meta={`${unavailableFeedsCount} unmeasured feeds`}
            tone="twilight"
            active={detailPanel?.id === 'nightsight-telemetry-status'}
            onClick={openTelemetryPanel}
          />
        </div>
      </footer>
    </div>
  );
}
