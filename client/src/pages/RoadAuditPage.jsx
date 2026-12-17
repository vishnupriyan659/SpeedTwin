import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Compass,
  Camera,
  Film,
  Sliders,
  Download,
  CheckCircle2,
  AlertTriangle,
  Cpu
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { v9Api, scenarioApi } from '../api/client.js';
import { formatINR } from '../utils/formatters.js';

export default function RoadAuditPage() {
  const [searchParams] = useSearchParams();
  const { activeCorridorId, corridors, mapBundle } = useAppStore();
  const activeCorridor = corridors.find((c) => c._id === activeCorridorId) || corridors[0];
  const segments = mapBundle?.segments || [];

  const [selectedSegId, setSelectedSegId] = useState(searchParams.get('segmentId') || '');
  const [reportRows, setReportRows] = useState([]);
  const [transitionZones, setTransitionZones] = useState([]);
  const [surveysData, setSurveysData] = useState({ surveys: [], images: [], cvRegistry: null });

  // Geotagged Survey + Photo / Video Frame Upload State
  const [surveyForm, setSurveyForm] = useState({
    travelDirection: 'BOTH',
    laneCount: 2,
    medianType: 'NONE_CONFIRMED',
    shoulderType: 'EARTHEN_GRAVEL',
    pedestrianFacility: 'NONE_CONFIRMED',
    lightingStatus: 'LIGHTING_REQUIRES_INSPECTION',
    markingCondition: 'POTENTIALLY_FADED',
    notes: ''
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [extractedFrameBase64, setExtractedFrameBase64] = useState(null);
  const [frameTimeSec, setFrameTimeSec] = useState(0);
  const [submittingSurvey, setSubmittingSurvey] = useState(false);
  const [lastSurveyResult, setLastSurveyResult] = useState(null);
  const videoRef = useRef(null);

  // Before-and-After Road Design Simulator State
  const [treatments, setTreatments] = useState([]);
  const [simSelectedIds, setSimSelectedIds] = useState(['TRT_GATEWAY_TREATMENT', 'TRT_FOOTPATH']);
  const [simMods, setSimMods] = useState({
    pedestrianSeparation: 'CONFIRMED_PRESENT',
    footpathAvailable: 'YES',
    pavedShoulder: 'YES'
  });
  const [simResult, setSimResult] = useState(null);
  const [simRunning, setSimRunning] = useState(false);

  // Village Transition Zone Designer Map
  const tzMapRef = useRef(null);
  const tzContainerRef = useRef(null);

  useEffect(() => {
    if (!selectedSegId && segments.length > 0) {
      setSelectedSegId(segments[0]._id);
    }
  }, [segments, selectedSegId]);

  const loadAuditBundle = async () => {
    if (!activeCorridor?._id) return;
    const [rep, zn, srvs, trts] = await Promise.all([
      v9Api.roadAuditReport(activeCorridor._id).catch(() => ({ rows: [] })),
      v9Api.speedZones(activeCorridor._id).catch(() => ({ transitionZones: [] })),
      v9Api.listSurveys({ corridorId: activeCorridor._id }).catch(() => ({ surveys: [], images: [] })),
      scenarioApi.listInterventions().catch(() => ({ interventions: [] }))
    ]);
    setReportRows(rep.rows || []);
    setTransitionZones(zn.transitionZones || []);
    setSurveysData(srvs);
    setTreatments(trts.interventions || []);
  };

  useEffect(() => {
    loadAuditBundle();
  }, [activeCorridor?._id]);

  // Render Village Transition Zone Designer Geographic Map (7.6)
  useEffect(() => {
    if (!tzContainerRef.current) return;
    if (!tzMapRef.current) {
      const map = new maplibregl.Map({
        container: tzContainerRef.current,
        style: {
          version: 8,
          sources: {
            osm: {
              type: 'raster',
              tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
              tileSize: 256,
              attribution: '© OpenStreetMap contributors'
            }
          },
          layers: [
            { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-brightness-max': 0.7, 'raster-saturation': -0.3 } }
          ]
        },
        center: [79.546, 11.926],
        zoom: 13.2
      });
      map.on('load', () => {
        map.addSource('tz-lines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({
          id: 'tz-lines-glow',
          type: 'line',
          source: 'tz-lines',
          paint: { 'line-color': '#F59E0B', 'line-width': 9, 'line-opacity': 0.85 }
        });
        map.addSource('tz-warnings', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({
          id: 'tz-warnings-pts',
          type: 'circle',
          source: 'tz-warnings',
          paint: { 'circle-radius': 7, 'circle-color': '#EF4444', 'circle-stroke-width': 2, 'circle-stroke-color': '#FFF' }
        });
      });
      tzMapRef.current = map;
    }

    const map = tzMapRef.current;
    const syncTz = () => {
      if (!map.getSource('tz-lines')) return;
      map.getSource('tz-lines').setData({
        type: 'FeatureCollection',
        features: transitionZones.map((tz) => ({
          type: 'Feature',
          properties: { name: tz.settlementName },
          geometry: tz.geometry
        }))
      });
      map.getSource('tz-warnings').setData({
        type: 'FeatureCollection',
        features: transitionZones
          .filter((tz) => tz.advanceWarningCoordinate)
          .map((tz) => ({
            type: 'Feature',
            properties: { code: tz.transitionCode },
            geometry: { type: 'Point', coordinates: tz.advanceWarningCoordinate }
          }))
      });
      if (transitionZones[0]?.advanceWarningCoordinate) {
        map.flyTo({ center: transitionZones[0].advanceWarningCoordinate, zoom: 13.6, duration: 500 });
      }
    };
    if (map.isStyleLoaded()) syncTz();
    else map.once('load', syncTz);
  }, [transitionZones]);

  const handleVideoFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file || !videoRef.current) return;
    videoRef.current.src = URL.createObjectURL(file);
  };

  const captureVideoFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(640, video.videoWidth);
    canvas.height = Math.round((canvas.width / video.videoWidth) * video.videoHeight);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setExtractedFrameBase64(canvas.toDataURL('image/jpeg', 0.82));
    setFrameTimeSec(Math.round(video.currentTime * 10) / 10);
  };

  const handleSurveySubmit = async (e) => {
    e.preventDefault();
    if (!activeCorridor?._id || !selectedSegId) return;
    setSubmittingSurvey(true);
    try {
      let res;
      if (photoFile) {
        const fd = new FormData();
        fd.append('corridorId', activeCorridor._id);
        fd.append('segmentId', selectedSegId);
        fd.append('travelDirection', surveyForm.travelDirection);
        fd.append('notes', surveyForm.notes);
        fd.append('observedFeatures', JSON.stringify(surveyForm));
        fd.append('image', photoFile);
        res = await v9Api.submitSurvey(fd, true);
      } else {
        res = await v9Api.submitSurvey({
          corridorId: activeCorridor._id,
          segmentId: selectedSegId,
          travelDirection: surveyForm.travelDirection,
          observedFeatures: surveyForm,
          notes: surveyForm.notes,
          mediaKind: extractedFrameBase64 ? 'VIDEO_FRAME' : 'PHOTO',
          frameTimestampSec: extractedFrameBase64 ? frameTimeSec : null,
          imageBase64: extractedFrameBase64 || null
        });
      }
      setLastSurveyResult(res);
      await loadAuditBundle();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setSubmittingSurvey(false);
    }
  };

  const handleRunDesignSimulation = async () => {
    if (!selectedSegId) return;
    setSimRunning(true);
    try {
      const res = await v9Api.simulateDesign({
        segmentId: selectedSegId,
        name: 'Rural Village Transition & Pedestrian Upgrade Scenario',
        proposedModifications: simMods,
        selectedTreatmentIds: simSelectedIds,
        effectivenessPosition: 0.5
      });
      setSimResult(res);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setSimRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="w-5 h-5 text-emerald-400" />
            <h1 className="text-lg font-bold text-slate-50">
              Module 2 — RoadAudit Infrastructure Screening, Village Transitions &amp; Design Simulator
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            PS1 Focus Area 2: Geometry &amp; settlement screening (distinguishing April 2025 4-lane NH-332 bypass vs bypassed village corridor), geotagged photo/video survey with TF.js COCO-SSD, and hypothetical before/after design simulation.
          </p>
        </div>
        {activeCorridor && (
          <a
            href={v9Api.roadAuditCsvUrl(activeCorridor._id)}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export RoadAudit CSV</span>
          </a>
        )}
      </div>

      {/* 7.6 Village Transition Zone Designer + 7.4 Geotagged Survey & CV Upload */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-100">
            Village Transition Zone Designer ({transitionZones.length} Candidate Gateways)
          </h2>
          <p className="text-[11px] text-slate-400">
            Amber corridors mark high-to-low speed village approach transitions; red rings indicate candidate upstream advance warning assessment points (~150m upstream).
          </p>
          <div ref={tzContainerRef} className="w-full h-64 rounded-xl border border-slate-800 overflow-hidden" />
          <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
            {transitionZones.map((tz) => (
              <div key={tz.transitionCode} className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-amber-300">{tz.settlementName}</span>
                  <span className="font-mono text-[10px] text-slate-300">
                    {tz.upstreamBenchmarkKmh} &rarr; {tz.downstreamBenchmarkKmh} km/h
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Conflicts: {(tz.pedestrianConflictPoints || []).map((c) => c.type).join(', ') || 'Approach transition'}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 7.4 & 7.5 Geotagged Infrastructure Survey + Video Frame Extractor + Pretrained TF.js CV */}
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-cyan-400" />
              <span>Geotagged Road Survey (Photo / Video Frame + TF.js CV)</span>
            </h2>
            <span className="text-[10px] text-amber-300">Passenger / Stationary Survey Only</span>
          </div>

          <form onSubmit={handleSurveySubmit} className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400">Target Road Segment</label>
                <select
                  value={selectedSegId}
                  onChange={(e) => setSelectedSegId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs mt-0.5"
                >
                  {segments.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.segmentCode} (km {s.chainageStartKm} · {s.primaryContext})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Median Separation</label>
                <select
                  value={surveyForm.medianType}
                  onChange={(e) => setSurveyForm((f) => ({ ...f, medianType: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs mt-0.5"
                >
                  <option value="NONE_CONFIRMED">Confirmed Absent (Undivided)</option>
                  <option value="RAISED_MEDIAN">Raised Median Present</option>
                  <option value="BARRIER_MEDIAN">Crash-Barrier Median</option>
                  <option value="UNKNOWN">Unknown</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Shoulder Condition</label>
                <select
                  value={surveyForm.shoulderType}
                  onChange={(e) => setSurveyForm((f) => ({ ...f, shoulderType: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs mt-0.5"
                >
                  <option value="PAVED">Confirmed Paved Shoulder</option>
                  <option value="EARTHEN_GRAVEL">Earthen / Unpaved Shoulder</option>
                  <option value="NONE_CONFIRMED">Confirmed Absent</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Pedestrian Facility</label>
                <select
                  value={surveyForm.pedestrianFacility}
                  onChange={(e) => setSurveyForm((f) => ({ ...f, pedestrianFacility: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs mt-0.5"
                >
                  <option value="NONE_CONFIRMED">Confirmed Absent</option>
                  <option value="SEGREGATED_FOOTPATH">Segregated Footpath</option>
                  <option value="SERVICE_ROAD">Service Road Separation</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2">
                <label className="text-[10px] text-slate-400 block mb-1">Upload Road Photo (JPEG/PNG)</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                  className="text-[11px] text-slate-300 w-full"
                />
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2">
                <label className="text-[10px] text-slate-400 flex items-center gap-1 mb-1">
                  <Film className="w-3 h-3" /> Or Extract Frame from Road Video
                </label>
                <input type="file" accept="video/*" onChange={handleVideoFileSelect} className="text-[11px] text-slate-300 w-full" />
              </div>
            </div>

            <video ref={videoRef} controls className="w-full max-h-28 rounded bg-black hidden" onLoadedData={(e) => e.currentTarget.classList.remove('hidden')} />
            {videoRef.current?.src && (
              <button
                type="button"
                onClick={captureVideoFrame}
                className="px-2.5 py-1 rounded bg-slate-800 border border-slate-700 text-[11px] text-cyan-300"
              >
                Extract Current Video Frame
              </button>
            )}

            <input
              type="text"
              placeholder="Field evidence notes (e.g., Unprotected village bus stop on undivided curve)"
              value={surveyForm.notes}
              onChange={(e) => setSurveyForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs"
            />

            <button
              type="submit"
              disabled={submittingSurvey}
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs"
            >
              {submittingSurvey ? 'Saving Survey & Running TF.js COCO-SSD...' : 'Record Geotagged Survey & Update Segment Ledger'}
            </button>
          </form>

          {lastSurveyResult && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 p-2.5 space-y-1 text-[11px]">
              <div className="font-semibold text-emerald-300">
                Saved {lastSurveyResult.survey?.surveyCode} ({lastSurveyResult.survey?.segmentCode})
              </div>
              {lastSurveyResult.imageEvidence?.cvExecution && (
                <div className="text-slate-300">
                  <Cpu className="w-3.5 h-3.5 inline mr-1 text-cyan-300" />
                  CV Status: <strong>{lastSurveyResult.imageEvidence.cvExecution.status}</strong> · Detections:{' '}
                  {lastSurveyResult.imageEvidence.cvExecution.detections?.length || 0}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 7.8 Before-and-After Road Design Simulator */}
      <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-amber-400" />
              <span>Before-and-After Rural Road Design Simulator</span>
            </h2>
            <p className="text-[11px] text-slate-400">
              Compares EXISTING observed road cross-section against PROPOSED engineering upgrades using SpeedTwin's Monte Carlo scenario engine.
            </p>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded bg-purple-500/20 text-purple-200 border border-purple-400/50">
            HYPOTHETICAL ENGINEERING SCENARIO
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-3 space-y-2">
            <div className="font-semibold text-slate-200">Select Proposed Treatments</div>
            <div className="max-h-36 overflow-y-auto space-y-1">
              {treatments.slice(0, 10).map((t) => (
                <label key={t.treatmentId} className="flex items-start gap-1.5 cursor-pointer text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={simSelectedIds.includes(t.treatmentId)}
                    onChange={(e) =>
                      setSimSelectedIds((prev) =>
                        e.target.checked ? [...prev, t.treatmentId] : prev.filter((x) => x !== t.treatmentId)
                      )
                    }
                  />
                  <span>{t.name}</span>
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={handleRunDesignSimulation}
              disabled={simRunning}
              className="w-full py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold"
            >
              {simRunning ? 'Simulating...' : 'Compare Existing vs Proposed Road'}
            </button>
          </div>

          {/* Conceptual 2D Cross-Section & Screening Comparison */}
          <div className="md:col-span-2 rounded-lg border border-slate-800 bg-[#0B1220] p-3 space-y-3">
            {/* Conceptual Cross-Section SVG Diagram */}
            <div className="grid grid-cols-2 gap-3 text-center text-[10px]">
              <div className="rounded border border-slate-800 p-2 bg-slate-950">
                <div className="font-bold text-red-300 mb-1">EXISTING RURAL CROSS-SECTION</div>
                <div className="h-10 flex items-center justify-center gap-0.5">
                  <div className="h-6 w-8 bg-amber-900/50 border border-amber-700/50 flex items-center justify-center">Dirt</div>
                  <div className="h-7 flex-1 bg-slate-700 flex items-center justify-center font-mono text-white">Undivided 2-Lane Mixed</div>
                  <div className="h-6 w-8 bg-amber-900/50 border border-amber-700/50 flex items-center justify-center">Dirt</div>
                </div>
              </div>
              <div className="rounded border border-emerald-500/40 p-2 bg-emerald-950/15">
                <div className="font-bold text-emerald-300 mb-1">PROPOSED HYPOTHETICAL CROSS-SECTION</div>
                <div className="h-10 flex items-center justify-center gap-0.5">
                  <div className="h-7 w-10 bg-emerald-700/40 border border-emerald-500 flex items-center justify-center">Walk</div>
                  <div className="h-7 w-7 bg-cyan-800/40 flex items-center justify-center">Shld</div>
                  <div className="h-7 flex-1 bg-slate-700 border-x-2 border-yellow-300 flex items-center justify-center font-mono text-white">Calmed Gateway</div>
                  <div className="h-7 w-7 bg-cyan-800/40 flex items-center justify-center">Shld</div>
                  <div className="h-7 w-10 bg-emerald-700/40 border border-emerald-500 flex items-center justify-center">Walk</div>
                </div>
              </div>
            </div>

            {simResult?.evaluation ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <CompMetric
                  label="Safety Priority Score"
                  before={simResult.evaluation.baseline?.safetyPriorityScore}
                  after={simResult.evaluation.projected?.safetyPriorityScore}
                />
                <CompMetric
                  label="VRU Risk Index"
                  before={simResult.evaluation.baseline?.vruRisk}
                  after={simResult.evaluation.projected?.vruRisk}
                />
                <CompMetric
                  label="Open-Highway Risk"
                  before={simResult.evaluation.baseline?.openHighwayRisk}
                  after={simResult.evaluation.projected?.openHighwayRisk}
                />
                <CompMetric
                  label="Candidate Benchmark"
                  before={`${simResult.evaluation.baseline?.candidateBenchmarkKmh || '—'} km/h`}
                  after={`${simResult.evaluation.projected?.candidateBenchmarkKmh || '—'} km/h`}
                />
              </div>
            ) : (
              <div className="text-[11px] text-slate-400">
                Click <strong>Compare Existing vs Proposed Road</strong> to compute hypothetical screening indicator shifts (no fabricated crash-reduction guarantees).
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function CompMetric({ label, before, after }) {
  return (
    <div className="rounded border border-slate-800 bg-slate-950 p-2">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="text-xs font-mono mt-0.5">
        <span className="text-red-300">{before ?? '—'}</span> &rarr;{' '}
        <strong className="text-emerald-300">{after ?? '—'}</strong>
      </div>
    </div>
  );
}
