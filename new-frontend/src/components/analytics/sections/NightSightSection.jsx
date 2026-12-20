import React, { useEffect, useMemo, useState } from 'react';
import {
  Moon,
  Sun,
  Sunset,
  Info,
  EyeOff,
  AlertCircle,
  MapPin,
  Upload,
  Navigation,
  Gauge,
} from 'lucide-react';
import { EXACT_EMPTY_MESSAGES } from '../../../adapters/analyticsAdapter.js';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import { isBackendConfigured, isValidMongoObjectId, speedtwinApi } from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import AnalyticsCorridorMap from '../AnalyticsCorridorMap.jsx';

const TIME_MODES = [
  { id: 'day', label: 'Day', icon: Sun, perceptionReactionSec: 2.5, frictionCoeff: 0.35 },
  { id: 'twilight', label: 'Twilight', icon: Sunset, perceptionReactionSec: 2.75, frictionCoeff: 0.32 },
  { id: 'night', label: 'Night', icon: Moon, perceptionReactionSec: 3.0, frictionCoeff: 0.30 },
];

const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];

// Standard IRC:73 / AASHTO Stopping Sight Distance (m) = 0.278 * V * t + V^2 / (254 * f)
function computeIrcRequiredSsdMeters(speedKmh, reactionSec, friction) {
  if (!Number.isFinite(speedKmh) || speedKmh <= 0) return null;
  const dReaction = 0.278 * speedKmh * reactionSec;
  const dBraking = (speedKmh * speedKmh) / (254 * friction);
  return Math.round(dReaction + dBraking);
}

export default function NightSightSection({ analytics, filteredSegments }) {
  const { nightSight, corridor } = analytics;
  const backendLive = isBackendConfigured();
  const nightScenarioMode = useAppStore((s) => s.analytics.nightScenarioMode);
  const setAnalyticsNightScenarioMode = useAppStore((s) => s.setAnalyticsNightScenarioMode);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);
  const setActiveNavSection = useAppStore((s) => s.setActiveNavSection);
  const setNavigationNightCaution = useAppStore((s) => s.setNavigationNightCaution);

  const [timeOfDay, setTimeOfDay] = useState('night');
  const [measuredSsdInput, setMeasuredSsdInput] = useState('');
  const [dayImagePreview, setDayImagePreview] = useState(null);
  const [nightImagePreview, setNightImagePreview] = useState(null);
  const [dayBrightnessProxy, setDayBrightnessProxy] = useState(null);
  const [nightBrightnessProxy, setNightBrightnessProxy] = useState(null);
  const [imageError, setImageError] = useState(null);
  const [liveNightContext, setLiveNightContext] = useState(null);
  const [liveDayNightCompare, setLiveDayNightCompare] = useState(null);

  const filteredIds = filteredSegments.map((s) => s.id);
  const isHypothetical = nightScenarioMode === 'hypothetical';
  const activeTimeSpec = TIME_MODES.find((m) => m.id === timeOfDay) || TIME_MODES[2];

  const activeSegment = useMemo(() => {
    if (selectedSegmentId) {
      const found = analytics.segments.find((s) => s.id === selectedSegmentId);
      if (found) return found;
    }
    return nightSight.candidateSegments[0] || filteredSegments[0] || analytics.segments[0] || null;
  }, [selectedSegmentId, analytics.segments, nightSight.candidateSegments, filteredSegments]);

  useEffect(() => {
    if (!backendLive) return;
    let active = true;
    const center = corridor.centerGps || [79.546, 11.926];
    speedtwinApi.nightSight
      .context({ lat: center[1], lng: center[0], corridorId: corridor.id })
      .then((res) => {
        if (active && res.ok) setLiveNightContext(res.data);
      });
    return () => {
      active = false;
    };
  }, [backendLive, corridor.id]);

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

  useEffect(() => {
    return () => {
      if (dayImagePreview) URL.revokeObjectURL(dayImagePreview);
      if (nightImagePreview) URL.revokeObjectURL(nightImagePreview);
    };
  }, [dayImagePreview, nightImagePreview]);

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

  // Computes mean relative luminance pixel proxy (0..255) strictly labelled as Preliminary Proxy — NOT measured lux
  const computeImageBrightnessProxy = (objectUrl, onReady) => {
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
  };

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

    if (backendLive && isValidMongoObjectId(corridor.id)) {
      const fd = new FormData();
      fd.append('image', file);
      fd.append('corridorId', corridor.id);
      if (activeSegment && isValidMongoObjectId(activeSegment.id)) {
        fd.append('segmentId', activeSegment.id);
      }
      fd.append('lightingContext', slot === 'day' ? 'DAYTIME' : 'NIGHTTIME');
      fd.append('notes', `NightSight ${slot} visibility image (${file.name})`);
      const res = await speedtwinApi.nightSight.analyzeImage(fd);
      if (!res.ok) {
        setImageError(res.error || 'Backend marking/image upload failed (sign in as Engineer if required).');
      }
    }
    e.target.value = '';
  };

  const handleEnableLiveDriveNightCaution = () => {
    setNavigationNightCaution(true);
    setActiveNavSection('live');
  };

  return (
    <div className="space-y-5">
      {/* NightSight Header with Day / Twilight / Night Selector */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#FFB547]">
              <Moon className="h-4 w-4 text-[#FFB547]" />
              <span>NightSight · Night-time Visibility &amp; Sight Distance Screening</span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5F5F3]">
              Day / Twilight / Night Visibility Audit · {corridor.code}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B8BBC0]">
              Compares IRC required stopping sight distance against field measurements, flags
              geometric &amp; VRU night-audit stretches, and analyses paired day/night photographs
              with strict proxy-versus-lux transparency.
            </p>
            {liveNightContext?.solar && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-lg border border-[#C2F75B]/40 bg-[#232426] px-2.5 py-1 text-[#8AF0C5]">
                  Live NOAA Solar: <strong>{liveNightContext.solar.actualCondition}</strong> · Sunrise {liveNightContext.solar.sunriseLocal} · Sunset {liveNightContext.solar.sunsetLocal}
                </span>
                {liveNightContext.weather?.available && (
                  <span className="rounded-lg border border-[#C2F75B]/40 bg-[#232426] px-2.5 py-1 text-[#BAE6FD]">
                    Open-Meteo Weather: <strong>{liveNightContext.weather.conditionLabel}</strong> · {liveNightContext.weather.temperatureC ?? '--'}°C · Atm. Vis {liveNightContext.weather.atmosphericVisibilityMetres != null ? `${Math.round(liveNightContext.weather.atmosphericVisibilityMetres)} m (not SSD)` : 'N/A'}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col items-end gap-2">
            {/* Day / Twilight / Night Selector */}
            <div className="flex items-center gap-1 rounded-xl border border-[#393A3D] bg-[#232426] p-1">
              {TIME_MODES.map((m) => {
                const Icon = m.icon;
                const active = timeOfDay === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setTimeOfDay(m.id)}
                    className={`st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      active
                        ? 'bg-[#C2F75B] text-[#151A0E]'
                        : 'text-[#B8BBC0] hover:text-[#F5F5F3]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Actual vs Hypothetical Audit Overlay */}
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1 rounded-xl border border-[#393A3D] bg-[#232426] p-1">
                {[
                  { id: 'actual', label: 'Actual Available Data' },
                  { id: 'hypothetical', label: 'Hypothetical Audit Checklist' },
                ].map((mode) => {
                  const active = nightScenarioMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setAnalyticsNightScenarioMode(mode.id)}
                      className={`st-interactive st-focus-ring rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        active
                          ? 'bg-[#303925] text-[#C2F75B]'
                          : 'text-[#B8BBC0] hover:text-[#F5F5F3]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleEnableLiveDriveNightCaution}
                className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-xl border border-[#FFB547]/45 bg-[#2E281C] px-2.5 py-1.5 text-[11px] font-semibold text-[#FFD085] hover:bg-[#3A3222] cursor-pointer"
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>Live Drive Night Caution</span>
              </button>
            </div>
          </div>
        </div>

        {/* Strict Atmospheric Visibility & Lighting Non-Inference Disclaimers */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#38BDF8]/30 bg-[#1E2A32] px-3.5 py-2.5 text-xs text-[#E3E4E5]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
            <div>
              <strong className="font-semibold text-[#F5F5F3]">
                {EXACT_EMPTY_MESSAGES.LIGHTING_DISCLAIMER}
              </strong>{' '}
              Unmeasured lighting, retroreflectivity, weather, and twilight feeds remain explicitly
              unavailable rather than defaulted.
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[#FFB547]/35 bg-[#2E281C] px-3.5 py-2.5 text-xs text-[#FFE2B3]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
            <div>
              <strong className="font-semibold">
                Atmospheric Visibility ≠ Roadway Stopping Sight Distance:
              </strong>{' '}
              Meteorological visibility from weather stations does <strong>NOT</strong> represent
              actual roadway stopping sight distance (headlight reach, curve occlusion, or glare).
            </div>
          </div>
        </div>
      </section>

      {/* Stopping Sight Distance Comparison & Day vs Night Summary */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#393A3D] pb-2.5">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-[#C2F75B]" />
              <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
                Required vs Independently Measured Stopping Sight Distance ·{' '}
                {activeSegment ? `Seg ${activeSegment.segmentNumber}` : corridor.code}
              </h3>
            </div>
            <span className="text-[11px] text-[#FFB547] tabular-nums">
              Mode: {activeTimeSpec.label} (t = {activeTimeSpec.perceptionReactionSec}s)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 tabular-nums">
            <div className="rounded-xl border border-[#FFB547]/35 bg-[#232426] p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#FFB547]">
                IRC Required SSD ({activeTimeSpec.label})
              </div>
              <div className="mt-1 font-display text-xl font-extrabold text-[#F5F5F3]">
                {requiredSsdM} m
              </div>
              <div className="mt-0.5 text-[10px] text-[#A1A5AC]">
                At {referenceSpeedKmh} km/h reference speed
              </div>
            </div>

            <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#C2F75B]">
                Measured Sight Distance
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="number"
                  min={10}
                  max={500}
                  value={measuredSsdInput}
                  onChange={(e) => setMeasuredSsdInput(e.target.value)}
                  placeholder="Not measured"
                  aria-label="Enter independently measured stopping sight distance in meters"
                  className="st-focus-ring w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1 font-display text-sm font-bold text-[#F5F5F3] placeholder-[#797D84]"
                />
                <span className="text-xs text-[#A1A5AC]">m</span>
              </div>
              <div className="mt-1 text-[10px] text-[#A1A5AC]">
                {measuredSsdNum === null
                  ? 'Enter field laser/wheel reading'
                  : measuredSsdNum < requiredSsdM
                    ? `Deficit: ${requiredSsdM - measuredSsdNum} m below required`
                    : `Margin: +${measuredSsdNum - requiredSsdM} m above required`}
              </div>
            </div>

            <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                Day vs Night SSD Delta
              </div>
              <div className="mt-1 font-display text-xl font-extrabold text-[#38BDF8]">
                +{nightRequiredSsdM - dayRequiredSsdM} m
              </div>
              <div className="mt-0.5 text-[10px] text-[#A1A5AC]">
                Day {dayRequiredSsdM} m → Night {nightRequiredSsdM} m
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-[11px]">
            {[
              { label: 'Sunrise / Sunset', value: backendLive ? 'Backend Solar API' : 'Unavailable' },
              { label: 'Weather / Rainfall', value: 'Unavailable' },
              { label: 'Atmospheric Visibility', value: 'Unavailable (Not SSD)' },
              { label: 'Road Marking Retro.', value: 'Field survey required' },
            ].map((env) => (
              <div
                key={env.label}
                className="rounded-xl border border-[#393A3D] bg-[#232426] px-3 py-2"
              >
                <div className="text-[10px] text-[#A1A5AC]">{env.label}</div>
                <div className="mt-0.5 font-semibold text-[#E3E4E5]">{env.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Paired Road Imagery Upload & Preliminary Brightness Proxy */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Paired Day / Night Road Imagery Check
            </h3>
            <span className="rounded-md border border-[#FFB547]/40 bg-[#2E281C] px-2 py-0.5 text-[10px] font-semibold text-[#FFD085]">
              Preliminary Proxy — Not Lux
            </span>
          </div>

          <p className="text-[11px] leading-relaxed text-[#B8BBC0]">
            Upload paired daytime and nighttime road photographs to inspect relative pixel luminance
            drop. Computed brightness is a <strong>preliminary proxy only</strong> and does{' '}
            <strong>NOT</strong> represent calibrated illumination in lux.
          </p>

          {imageError && (
            <div className="rounded-lg border border-[#FF5267]/45 bg-[#2F1D21] px-3 py-1.5 text-[11px] text-[#FFA3AE]">
              {imageError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {[
              {
                slot: 'day',
                title: 'Daytime Frame',
                preview: dayImagePreview,
                proxy: dayBrightnessProxy,
              },
              {
                slot: 'night',
                title: 'Nighttime Frame',
                preview: nightImagePreview,
                proxy: nightBrightnessProxy,
              },
            ].map((card) => (
              <div
                key={card.slot}
                className="rounded-xl border border-[#393A3D] bg-[#232426] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#E3E4E5]">{card.title}</span>
                  <span className="font-mono text-[10px] text-[#FFB547] tabular-nums">
                    {card.proxy !== null ? `Proxy ${card.proxy}%` : '—'}
                  </span>
                </div>
                {card.preview ? (
                  <img
                    src={card.preview}
                    alt={`${card.title} road photo`}
                    className="h-24 w-full rounded-lg object-cover border border-[#393A3D]"
                  />
                ) : (
                  <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-[#484A4E] bg-[#1C1D1F] text-[10.5px] text-[#797D84]">
                    No image uploaded
                  </div>
                )}
                <label className="st-interactive flex w-full items-center justify-center gap-1 rounded-lg border border-[#484A4E] bg-[#2B2C2F] py-1 text-[10.5px] font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/55 hover:text-[#C2F75B] cursor-pointer">
                  <Upload className="h-3 w-3" />
                  <span>Upload {card.slot}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handlePairedImageUpload(card.slot, e)}
                    className="sr-only"
                  />
                </label>
              </div>
            ))}
          </div>

          {dayBrightnessProxy !== null && nightBrightnessProxy !== null && (
            <div className="rounded-xl border border-[#38BDF8]/35 bg-[#1E2A32] px-3 py-2 text-[11px] text-[#E3E4E5] tabular-nums">
              Relative luminance proxy contrast: Day {dayBrightnessProxy}% vs Night{' '}
              {nightBrightnessProxy}% (preliminary image proxy — confirm pavement lux with a
              calibrated lux meter during night audit).
            </div>
          )}
        </div>
      </section>

      {/* Embedded Spatial Map + Backend Telemetry Unavailability Matrix */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <AnalyticsCorridorMap
            analytics={analytics}
            filteredIds={filteredIds}
            visualMode="night"
            heightClass="h-[320px] sm:h-[380px]"
            title="Night-Attention Screening Candidates (Geometry & Frontage)"
          />
        </div>

        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 xl:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#F5F5F3]">
                NightSight Telemetry Status
              </h3>
              <span className="text-xs font-semibold text-[#FFB547]">Additional Data Required</span>
            </div>
            <p className="mt-0.5 text-xs text-[#A1A5AC]">
              Live atmospheric, twilight, and street-lighting feeds are currently unavailable.
            </p>

            <div className="mt-3.5 space-y-2.5">
              {nightSight.unavailableTelemetry.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#393A3D] bg-[#232426] px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#E3E4E5]">{item.label}</span>
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#B8BBC0]">
                      <EyeOff className="h-3 w-3 text-[#FFB547]" />
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#A1A5AC]">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Screening-Derived Night Audit Candidate Stretches */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#393A3D] pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Nighttime Inspection Recommendations &amp; Candidate Stretches
            </h3>
            <p className="text-[11px] text-[#A1A5AC]">
              Derived strictly from existing preview VRU risk, OSM curvature (≥18°), and unverified
              frontage signage ({nightSight.candidateSegments.length} segments flagged for night
              field check)
            </p>
          </div>
          {isHypothetical && (
            <span className="rounded-md border border-[#C2F75B]/45 bg-[#303925] px-2 py-0.5 text-[10.5px] font-semibold text-[#C2F75B]">
              Audit Checklist Overlay Active
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {nightSight.candidateSegments.slice(0, 12).map((seg) => {
            const isActive = selectedSegmentId === seg.id || hoveredSegmentId === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                onClick={() => setAnalyticsSelectedSegment(seg.id, { focusMap: true })}
                className={`st-interactive flex flex-col justify-between gap-2 rounded-xl border p-3 text-left text-xs cursor-pointer ${
                  isActive
                    ? 'border-[#C2F75B]/65 bg-[#323336]'
                    : 'border-[#393A3D] bg-[#232426] hover:border-[#484A4E] hover:bg-[#323336]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 tabular-nums">
                    <span className="font-display font-bold text-[#F5F5F3]">
                      Segment {seg.segmentNumber}
                    </span>
                    <span className="text-[10.5px] text-[#FFB547]">
                      {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#B8BBC0]">{seg.roadContext}</div>
                  <ul className="mt-2 space-y-1 text-[10.5px] text-[#B8BBC0]">
                    {seg.nightAttentionReasons.slice(0, 2).map((r, i) => (
                      <li key={`${seg.id}-nr-${i}`} className="flex items-start gap-1.5">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FFB547]" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                  {isHypothetical && (
                    <div className="mt-2 border-t border-[#393A3D] pt-1.5 text-[10.5px] text-[#E3E4E5]">
                      Hypothetical audit check: Verify retroreflective speed signs, edge lines, and
                      pedestrian sight distance after dusk.
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-[#393A3D] pt-2 text-[10.5px] text-[#A1A5AC] tabular-nums">
                  <span>VRU: {seg.vruRisk ?? '—'} · Curve: {seg.curvatureDeg}°</span>
                  <span className="inline-flex items-center gap-1 text-[#C2F75B]">
                    <MapPin className="h-3 w-3" />
                    Locate
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
