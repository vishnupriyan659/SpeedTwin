import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Signpost,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileDown,
  ShieldCheck,
  Wrench,
  Eye,
  Cpu,
  RefreshCw,
  MapPin
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { v9Api } from '../api/client.js';

const GAP_LABEL_META = {
  SIGN_VERIFIED: {
    label: 'Sign Verified',
    color: '#10B981',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
  },
  POSSIBLE_SIGNAGE_GAP: {
    label: 'Possible Signage Gap',
    color: '#EF4444',
    badge: 'bg-red-500/15 text-red-300 border-red-500/40'
  },
  SIGN_CONDITION_REVIEW: {
    label: 'Condition / Conflict Review',
    color: '#F59E0B',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/40'
  },
  SIGN_NOT_OBSERVED: {
    label: 'Expected Sign Not Yet Surveyed',
    color: '#06B6D4',
    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
  },
  INSUFFICIENT_SURVEY_COVERAGE: {
    label: 'Insufficient Survey Coverage',
    color: '#64748B',
    badge: 'bg-slate-800 text-slate-300 border-slate-700'
  }
};

const SIGN_TYPES = [
  { value: '', label: 'Auto-infer via TF.js / OCR (or choose manually)' },
  { value: 'SPEED_LIMIT', label: 'Speed Limit Sign (IRC:67 Mandatory)' },
  { value: 'STOP', label: 'STOP Sign' },
  { value: 'CURVE_WARNING', label: 'Curve Warning Sign' },
  { value: 'CHEVRON_ALIGNMENT', label: 'Curve Chevron Alignment Marker' },
  { value: 'SCHOOL_ZONE', label: 'School Zone Ahead Warning' },
  { value: 'VILLAGE_GATEWAY', label: 'Village Settlement Gateway Sign' },
  { value: 'JUNCTION_WARNING', label: 'Side-Road / Crossroad Junction Warning' },
  { value: 'OTHER_SAFETY_SIGN', label: 'Other Cautionary / Informatory Sign' }
];

const SIGN_CONDITIONS = [
  'GOOD',
  'FADED',
  'DAMAGED',
  'TILTED',
  'OBSTRUCTED',
  'UNREADABLE',
  'POORLY_POSITIONED'
];

function generateSampleSignBlob(kind = 'SPEED_40') {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, 0, 320, 320);

    // Signpost pole
    ctx.fillStyle = '#475569';
    ctx.fillRect(150, 220, 20, 100);

    if (kind === 'SPEED_40') {
      // Circular regulatory speed-limit 40 sign
      ctx.beginPath();
      ctx.arc(160, 135, 92, 0, Math.PI * 2);
      ctx.fillStyle = '#DC2626';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(160, 135, 68, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 74px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('40', 160, 138);
    } else {
      // Octagonal STOP sign
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      const cx = 160;
      const cy = 135;
      const r = 88;
      for (let i = 0; i < 8; i += 1) {
        const angle = (Math.PI / 8) + (i * Math.PI) / 4;
        const x = cx + r * Math.cos(angle);
        const y = cy + r * Math.sin(angle);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 46px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STOP', 160, 137);
    }

    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.92);
  });
}

export default function SignAuditPage() {
  const { activeCorridorId, mapBundle } = useAppStore();
  const segments = mapBundle?.segments || [];

  const [inventory, setInventory] = useState([]);
  const [demoRuns, setDemoRuns] = useState([]);
  const [gapAudit, setGapAudit] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [modelRegistry, setModelRegistry] = useState(null);
  const [loading, setLoading] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [lastResult, setLastResult] = useState(null);
  const [includeDemoInList, setIncludeDemoInList] = useState(false);

  const [form, setForm] = useState({
    segmentId: '',
    signType: '',
    observedValue: '',
    condition: 'GOOD',
    direction: 'FORWARD',
    latitude: '',
    longitude: '',
    notes: ''
  });
  const [imageFile, setImageFile] = useState(null);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);

  const loadSignAuditData = async () => {
    if (!activeCorridorId) return;
    setLoading(true);
    try {
      const [invRes, gapRes] = await Promise.all([
        v9Api.signInventory({ corridorId: activeCorridorId, includeDemo: 'false' }),
        v9Api.signGapAudit(activeCorridorId)
      ]);
      setInventory(invRes.signs || []);
      setModelRegistry(invRes.modelRegistry || gapRes.modelRegistry || null);
      setGapAudit(gapRes);
      setTasks(gapRes.maintenanceTasks || invRes.maintenanceTasks || []);
    } catch (err) {
      console.error('SignAudit load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSignAuditData();
  }, [activeCorridorId]);

  useEffect(() => {
    if (segments.length > 0 && !form.segmentId) {
      const candidate =
        segments.find((s) => (s.contexts || []).includes('village_entrance') || (s.contexts || []).includes('sharp_curve')) ||
        segments[0];
      if (candidate) {
        setForm((prev) => ({
          ...prev,
          segmentId: candidate._id,
          latitude: String(candidate.centroid?.coordinates?.[1] ?? 11.926),
          longitude: String(candidate.centroid?.coordinates?.[0] ?? 79.546)
        }));
      }
    }
  }, [segments]);

  const handleSegmentSelect = (segId) => {
    const seg = segments.find((s) => s._id === segId);
    setForm((prev) => ({
      ...prev,
      segmentId: segId,
      latitude: seg ? String(seg.centroid?.coordinates?.[1] ?? '') : prev.latitude,
      longitude: seg ? String(seg.centroid?.coordinates?.[0] ?? '') : prev.longitude
    }));
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6)
        }));
      },
      () => {}
    );
  };

  const handleInspectSubmit = async (e) => {
    e.preventDefault();
    if (!activeCorridorId) return;
    setInspecting(true);
    try {
      const fd = new FormData();
      fd.append('corridorId', activeCorridorId);
      if (form.segmentId) fd.append('segmentId', form.segmentId);
      if (form.signType) fd.append('signType', form.signType);
      if (form.observedValue) fd.append('observedValue', form.observedValue);
      fd.append('condition', form.condition);
      fd.append('direction', form.direction);
      if (form.latitude) fd.append('latitude', form.latitude);
      if (form.longitude) fd.append('longitude', form.longitude);
      fd.append('notes', form.notes);
      fd.append('isSampleDemo', 'false');
      if (imageFile) fd.append('image', imageFile);

      const res = await v9Api.inspectSign(fd, true);
      setLastResult(res);
      setImageFile(null);
      await loadSignAuditData();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setInspecting(false);
    }
  };

  const handleRunIsolatedSampleBenchmark = async (kind = 'SPEED_40') => {
    setInspecting(true);
    try {
      const blob = await generateSampleSignBlob(kind);
      const fd = new FormData();
      fd.append('isSampleDemo', 'true');
      fd.append('condition', 'GOOD');
      fd.append('direction', 'FORWARD');
      fd.append(
        'notes',
        `Isolated TF.js COCO-SSD + Tesseract OCR pipeline benchmark (${kind}) — NOT attached to any real Villupuram road segment`
      );
      fd.append('image', blob, `sample-${kind.toLowerCase()}.jpg`);

      const res = await v9Api.inspectSign(fd, true);
      setLastResult(res);
      if (res.signObservation) {
        setDemoRuns((prev) => [res.signObservation, ...prev.slice(0, 4)]);
      }
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setInspecting(false);
    }
  };

  const handleVerifySign = async (signId, action = 'verify', confirmedValue = null) => {
    try {
      await v9Api.verifySign(signId, { action, confirmedValue });
      await loadSignAuditData();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  const handleResolveTask = async (taskId, status) => {
    try {
      await v9Api.resolveSignTask(taskId, {
        status,
        note: `Updated via SignAudit AI workspace (${status})`
      });
      await loadSignAuditData();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  // Build audit lookup map by segmentCode
  const auditBySegCode = useMemo(() => {
    const map = new Map();
    for (const a of gapAudit?.audits || []) {
      map.set(a.segmentCode, a);
    }
    return map;
  }, [gapAudit]);

  // Initialize MapLibre Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors (ODbL 1.0)'
          }
        },
        layers: [
          {
            id: 'osm-base',
            type: 'raster',
            source: 'osm',
            paint: { 'raster-brightness-max': 0.68, 'raster-saturation': -0.3 }
          }
        ]
      },
      center: [79.546, 11.926],
      zoom: 13
    });
    map.addControl(new maplibregl.NavigationControl(), 'bottom-right');

    map.on('load', () => {
      map.addSource('sign-gap-segments', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'sign-gap-line',
        type: 'line',
        source: 'sign-gap-segments',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 5.5,
          'line-opacity': 0.92
        }
      });

      map.addSource('sign-markers', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'sign-markers-circle',
        type: 'circle',
        source: 'sign-markers',
        paint: {
          'circle-radius': 7,
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#0B1220'
        }
      });
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update map data
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const segFeatures = segments
      .filter((s) => s.geometry?.coordinates)
      .map((s) => {
        const a = auditBySegCode.get(s.segmentCode);
        const lbl = a?.auditLabel || 'INSUFFICIENT_SURVEY_COVERAGE';
        return {
          type: 'Feature',
          geometry: s.geometry,
          properties: {
            segmentCode: s.segmentCode,
            auditLabel: lbl,
            color: GAP_LABEL_META[lbl]?.color || '#64748B'
          }
        };
      });

    const signFeatures = inventory
      .filter((sgn) => !sgn.isSampleDemo && sgn.location?.coordinates)
      .map((sgn) => ({
        type: 'Feature',
        geometry: sgn.location,
        properties: {
          signCode: sgn.signCode,
          signType: sgn.signType,
          color:
            sgn.verificationStatus === 'SIGN_VERIFIED'
              ? '#10B981'
              : sgn.condition !== 'GOOD'
                ? '#EF4444'
                : '#F59E0B'
        }
      }));

    map.getSource('sign-gap-segments')?.setData({
      type: 'FeatureCollection',
      features: segFeatures
    });
    map.getSource('sign-markers')?.setData({
      type: 'FeatureCollection',
      features: signFeatures
    });

    if (segFeatures.length > 0 && segFeatures[0].geometry.coordinates?.length > 0) {
      const mid = segFeatures[Math.floor(segFeatures.length / 2)].geometry.coordinates[0];
      if (Array.isArray(mid) && mid.length === 2) {
        map.easeTo({ center: mid, duration: 600 });
      }
    }
  }, [segments, auditBySegCode, inventory]);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-[#111C2E] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40">
              PS1 FOCUS AREA 4 · MODULE 4
            </span>
            <h1 className="text-lg font-bold text-slate-50 flex items-center gap-2">
              <Signpost className="w-5 h-5 text-amber-400" />
              SignAudit AI — Rural Signage Inspection, CV Detection &amp; Gap Screening
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Legitimate pretrained TensorFlow.js COCO-SSD + Tesseract OCR assistance with mandatory human verification
            gate and evidence-honest rural signage gap screening.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeCorridorId && (
            <>
              <a
                href={v9Api.signExportUrl(activeCorridorId, 'pdf')}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-emerald-500/60 text-xs font-medium text-slate-200 flex items-center gap-1.5"
              >
                <FileDown className="w-3.5 h-3.5 text-emerald-400" />
                <span>Signage Audit PDF</span>
              </a>
              <a
                href={v9Api.signExportUrl(activeCorridorId, 'csv')}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/60 text-xs font-medium text-slate-200 flex items-center gap-1.5"
              >
                <FileDown className="w-3.5 h-3.5 text-cyan-400" />
                <span>Gap Inventory CSV</span>
              </a>
            </>
          )}
          <button
            type="button"
            onClick={loadSignAuditData}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Gap Audit</span>
          </button>
        </div>
      </div>

      {/* Gap Screening KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {Object.entries(GAP_LABEL_META).map(([key, meta]) => (
          <div key={key} className="bg-[#111C2E] border border-slate-800 rounded-xl p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-400">{meta.label}</span>
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: meta.color }} />
            </div>
            <div className="text-xl font-bold text-slate-100 mt-1">
              {gapAudit?.labelSummary?.[key] ?? 0}
            </div>
            <div className="text-[10px] font-mono text-slate-500 mt-0.5">{key}</div>
          </div>
        ))}
      </div>

      {/* Main Two-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Map + Model Provenance */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-[#111C2E] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">
                Geospatial Signage Gap Screening &amp; Observed Sign Inventory ({inventory.length} real observed signs)
              </span>
              <span className="text-[11px] text-amber-300">
                Unobserved segments ≠ confirmed missing physical sign
              </span>
            </div>
            <div ref={mapContainerRef} className="h-[370px] w-full" />
          </div>

          {/* Model Provenance & Domain Limitation Disclosure */}
          <div className="bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Cpu className="w-4 h-4" />
                Pretrained Computer Vision &amp; OCR Provenance Registry
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                Apache-2.0 Open-Source Runtime
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3">
                <div className="font-semibold text-slate-200">
                  {modelRegistry?.objectDetector?.modelName || '@tensorflow-models/coco-ssd (lite_mobilenet_v2)'}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Detects COCO road classes (`stop sign`, `traffic light`, `person`, `car`, `bus`, `truck`, `motorcycle`).
                  Does <strong>not</strong> classify full Indian IRC:67 cautionary triangles without engineer confirmation.
                </div>
              </div>
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3">
                <div className="font-semibold text-slate-200">
                  {modelRegistry?.ocrEngine?.modelName || 'tesseract.js v5 Numeric Speed-Limit OCR'}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Extracts candidate speed-limit numerals (`20–120 km/h`). Mandatory human engineer confirmation is
                  required before updating legal `PostedSpeedLimit` records.
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              <strong>Research &amp; Licensing Note:</strong> Sign taxonomy follows IRC:67 and Mapillary Traffic Sign
              Dataset (MTSD, CC-BY-NC-SA 4.0 methodological reference only; no restricted non-commercial weights are
              bundled). Smartphone photographs cannot certify physical retroreflectivity (`cd/lx/m²`).
            </p>
          </div>
        </div>

        {/* Right: Upload / CV Inference Form + Isolated Sample Benchmark */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Upload className="w-4 h-4 text-emerald-400" />
                Geotagged Rural Sign Inspection
              </h2>
              <button
                type="button"
                onClick={handleUseBrowserGps}
                className="text-[11px] px-2 py-1 rounded bg-slate-900 border border-slate-700 text-cyan-300 hover:border-cyan-500/60 flex items-center gap-1"
              >
                <MapPin className="w-3 h-3" />
                <span>Use GPS</span>
              </button>
            </div>

            <form onSubmit={handleInspectSubmit} className="space-y-2.5 text-xs">
              <div>
                <label className="block text-slate-300 mb-1">Target Rural Road Segment</label>
                <select
                  aria-label="Sign Target Road Segment"
                  value={form.segmentId}
                  onChange={(e) => handleSegmentSelect(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                >
                  {segments.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.segmentCode} · {s.primaryContext} (Chainage {s.chainageStartKm} km)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-slate-300 mb-1">Sign Type</label>
                  <select
                    aria-label="Sign Type"
                    value={form.signType}
                    onChange={(e) => setForm({ ...form, signType: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  >
                    {SIGN_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Physical Condition</label>
                  <select
                    aria-label="Sign Physical Condition"
                    value={form.condition}
                    onChange={(e) => setForm({ ...form, condition: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  >
                    {SIGN_CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-300 mb-1">Observed Value</label>
                  <input
                    value={form.observedValue}
                    onChange={(e) => setForm({ ...form, observedValue: e.target.value })}
                    placeholder="e.g. 40 or STOP"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Latitude</label>
                  <input
                    value={form.latitude}
                    onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Longitude</label>
                  <input
                    value={form.longitude}
                    onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 font-mono text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1">
                  Road Sign Photograph (JPEG/PNG/WebP ≤ 5 MB — runs TF.js COCO-SSD + OCR)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-300 file:mr-3 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:bg-slate-800 file:text-emerald-300"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Field Inspection Notes</label>
                <input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Mounting height, vegetation sightline clearance, sheeting state..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={inspecting}
                className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition disabled:opacity-50"
              >
                {inspecting ? 'Running Pretrained CV + OCR Pipeline...' : 'Record Geotagged Sign Observation'}
              </button>
            </form>

            {/* Clearly Separated Isolated CV Benchmark Generator */}
            <div className="pt-2.5 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-purple-300 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Isolated Pretrained CV + OCR Pipeline Benchmark (Sample Demo Only)
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Generates a labelled test image (`isSampleDemo: true`) to verify real server-side TensorFlow.js &amp;
                Tesseract OCR execution <strong>without</strong> attaching fake images to any Villupuram rural segment.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={inspecting}
                  onClick={() => handleRunIsolatedSampleBenchmark('SPEED_40')}
                  className="px-2.5 py-1.5 rounded-lg bg-purple-950/70 border border-purple-500/40 hover:border-purple-400 text-[11px] font-medium text-purple-200"
                >
                  Test &ldquo;40&rdquo; Speed Sign OCR
                </button>
                <button
                  type="button"
                  disabled={inspecting}
                  onClick={() => handleRunIsolatedSampleBenchmark('STOP')}
                  className="px-2.5 py-1.5 rounded-lg bg-purple-950/70 border border-purple-500/40 hover:border-purple-400 text-[11px] font-medium text-purple-200"
                >
                  Test &ldquo;STOP&rdquo; Sign CV+OCR
                </button>
              </div>
            </div>
          </div>

          {/* Latest CV Inference Output */}
          {lastResult && (
            <div className="bg-[#111C2E] border border-cyan-500/40 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
                  <Eye className="w-4 h-4" />
                  Latest Inspection Result ({lastResult.signObservation?.signCode})
                </span>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                    lastResult.signObservation?.isSampleDemo
                      ? 'bg-purple-950 text-purple-200 border-purple-500/50'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  }`}
                >
                  {lastResult.signObservation?.isSampleDemo
                    ? 'ISOLATED_SAMPLE_DEMO'
                    : lastResult.signObservation?.verificationStatus}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-950/70 p-2.5 rounded-lg border border-slate-800">
                <div>
                  <span className="text-slate-400">Inferred Sign:</span>{' '}
                  <strong className="text-slate-100">{lastResult.signObservation?.signType}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Observed Value:</span>{' '}
                  <strong className="text-emerald-300">{lastResult.signObservation?.observedValue || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Method:</span>{' '}
                  <span className="font-mono text-slate-200">{lastResult.signObservation?.detectionMethod}</span>
                </div>
                <div>
                  <span className="text-slate-400">CV Latency:</span>{' '}
                  <span className="font-mono text-slate-200">
                    {lastResult.cvExecution?.inferenceLatencyMs != null
                      ? `${lastResult.cvExecution.inferenceLatencyMs} ms`
                      : 'Manual only'}
                  </span>
                </div>
              </div>
              {lastResult.cvExecution && (
                <div className="text-[11px] text-slate-300 space-y-1">
                  <div>
                    <strong>COCO-SSD Detections:</strong>{' '}
                    {lastResult.cvExecution.detections?.length > 0
                      ? lastResult.cvExecution.detections
                          .map((d) => `${d.className} (${Math.round(d.confidence * 100)}%)`)
                          .join(', ')
                      : '0 generic COCO classes above threshold'}
                  </div>
                  {lastResult.cvExecution.ocrResult && (
                    <div>
                      <strong>Tesseract Digit OCR:</strong>{' '}
                      {lastResult.cvExecution.ocrResult.candidateSpeedLimitKmh
                        ? `${lastResult.cvExecution.ocrResult.candidateSpeedLimitKmh} km/h (conf ${Math.round(
                            (lastResult.cvExecution.ocrResult.ocrConfidence || 0) * 100
                          )}%)`
                        : lastResult.cvExecution.ocrResult.rawExtractedText || lastResult.cvExecution.ocrResult.error || 'No speed numeral isolated'}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Human Verification Queue + Prioritised Signage Maintenance Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Observed Signs & Human Verification Gate */}
        <div className="bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Observed Sign Inventory &amp; Human Verification Gate
            </h2>
            {demoRuns.length > 0 && (
              <label className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={includeDemoInList}
                  onChange={(e) => setIncludeDemoInList(e.target.checked)}
                />
                Show isolated sample runs ({demoRuns.length})
              </label>
            )}
          </div>

          <div className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
            {[...inventory, ...(includeDemoInList ? demoRuns : [])].length === 0 ? (
              <div className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-lg p-3">
                No field sign photographs have been uploaded for this rural corridor yet. Segments remain honestly
                classified as <code className="text-cyan-300">SIGN_NOT_OBSERVED</code> or{' '}
                <code className="text-slate-300">INSUFFICIENT_SURVEY_COVERAGE</code> rather than fabricated.
              </div>
            ) : (
              [...inventory, ...(includeDemoInList ? demoRuns : [])].map((sgn) => (
                <div
                  key={sgn._id}
                  className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-100">{sgn.signCode}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 text-[10px] font-mono">
                        {sgn.signType} {sgn.observedValue ? `(${sgn.observedValue})` : ''}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded border border-slate-700 text-slate-300">
                        {sgn.condition}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Segment: <strong>{sgn.segmentCode || 'ISOLATED_BENCHMARK'}</strong> · Method:{' '}
                      {sgn.detectionMethod} · Status: <strong>{sgn.verificationStatus}</strong>
                    </div>
                  </div>

                  {!sgn.isSampleDemo && sgn.verificationStatus === 'PENDING_HUMAN_VERIFICATION' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleVerifySign(sgn._id, 'verify', sgn.observedValue)}
                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Verify Sign</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifySign(sgn._id, 'dismiss')}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Prioritised Maintenance & Gap Inspection Tasks */}
        <div className="bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Wrench className="w-4 h-4 text-amber-400" />
            Prioritised Signage Maintenance &amp; Gap Tasks ({tasks.length})
          </h2>

          <div className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
            {tasks.length === 0 ? (
              <div className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-lg p-3">
                No degraded sign observations (`FADED`, `DAMAGED`, `OBSTRUCTED`, `TILTED`) or surveyed signage gaps
                currently queued. Submit a geotagged sign survey above to generate targeted maintenance tasks.
              </div>
            ) : (
              tasks.map((t) => (
                <div
                  key={t._id}
                  className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="max-w-md">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-amber-300">{t.segmentCode}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        Priority {t.priorityScore}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-slate-700 text-cyan-300">
                        {t.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1">{t.recommendedAction}</p>
                  </div>
                  {t.status === 'OPEN' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleResolveTask(t._id, 'RESOLVED')}
                        className="px-2.5 py-1 rounded bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-medium"
                      >
                        Mark Resolved
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveTask(t._id, 'DISMISSED')}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
