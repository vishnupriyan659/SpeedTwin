import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer
} from 'recharts';
import {
  Gauge,
  RefreshCw,
  ArrowRightLeft,
  Radio,
  MapPin,
  ClipboardList,
  Download,
  Upload,
  Play,
  Square,
  Trash2,
  HelpCircle,
  Moon,
  Sun
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { v9Api, v10Api } from '../api/client.js';

const SUB_TABS = [
  { id: 'zones', label: 'Zones & Transitions (EN/TA)', icon: ArrowRightLeft },
  { id: 'pilot', label: '6 Genuine Rural Pilot Examples', icon: MapPin },
  { id: 'field', label: 'Field Data Collection Workspace', icon: ClipboardList }
];

export default function SpeedIntelligencePage() {
  const { activeCorridorId, corridors, selectCorridor } = useAppStore();
  const [subTab, setSubTab] = useState('zones');
  const [trafficAudit, setTrafficAudit] = useState(null);
  const [zoneData, setZoneData] = useState(null);
  const [v10Transitions, setV10Transitions] = useState([]);
  const [pilotExamples, setPilotExamples] = useState([]);
  const [selectedExampleKey, setSelectedExampleKey] = useState(null);
  const [loading, setLoading] = useState(true);
  const [probingLive, setProbingLive] = useState(false);

  // Section 11: Field Data Collection Workspace State
  const [fieldSessions, setFieldSessions] = useState([]);
  const [fieldObservations, setFieldObservations] = useState([]);
  const [fieldSummary, setFieldSummary] = useState({ totalObservations: 0, distinctIndependentJourneys: 0 });
  const [activeSession, setActiveSession] = useState(null);
  const [fieldConsent, setFieldConsent] = useState(false);
  const [vehicleCategory, setVehicleCategory] = useState('CAR_LMV');
  const [manualForm, setManualForm] = useState({
    latitude: '11.9272',
    longitude: '79.5460',
    observedSpeedKmh: '58',
    manualReferenceSpeedKmh: '56',
    gpsAccuracyMetres: '10',
    daylightCondition: 'DAYTIME',
    weatherCondition: 'DRY_CLEAR'
  });
  const [csvImportText, setCsvImportText] = useState('');
  const [fieldStatusMsg, setFieldStatusMsg] = useState('');

  const activeCorridor = corridors.find((c) => c._id === activeCorridorId) || corridors[0];

  const loadData = async (corrId) => {
    if (!corrId) return;
    setLoading(true);
    try {
      const [aud, zn, tr, ex, fld] = await Promise.all([
        v9Api.ruralTrafficCoverage({ corridorId: corrId }),
        v9Api.speedZones(corrId),
        v10Api.transitions(corrId).catch(() => ({ transitions: [] })),
        v10Api.ruralPilotExamples().catch(() => ({ examples: [] })),
        v10Api.fieldSessions().catch(() => ({ sessions: [], observations: [], summary: {} }))
      ]);
      setTrafficAudit(aud.audit);
      setZoneData(zn);
      setV10Transitions(tr.transitions || []);
      setPilotExamples(ex.examples || []);
      if (ex.examples?.length > 0 && !selectedExampleKey) {
        setSelectedExampleKey(ex.examples[0].exampleKey);
      }
      setFieldSessions(fld.sessions || []);
      setFieldObservations(fld.observations || []);
      setFieldSummary(fld.summary || { totalObservations: 0, distinctIndependentJourneys: 0 });
      const openSess = (fld.sessions || []).find((s) => s.status === 'ACTIVE');
      setActiveSession(openSess || null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeCorridor?._id) loadData(activeCorridor._id);
  }, [activeCorridor?._id]);

  const handleLiveRuralProbe = async () => {
    if (!activeCorridor?._id) return;
    setProbingLive(true);
    try {
      const res = await v9Api.ruralTrafficCoverage({ corridorId: activeCorridor._id, live: true });
      setTrafficAudit(res.audit);
    } finally {
      setProbingLive(false);
    }
  };

  const handleStartFieldSession = async () => {
    if (!fieldConsent) {
      setFieldStatusMsg('Explicit user consent checkbox is required before recording field speed observations.');
      return;
    }
    try {
      const res = await v10Api.startFieldSession({
        consentGranted: true,
        corridorId: activeCorridor?._id || null,
        vehicleCategory,
        collectionMethod: 'SMARTPHONE_GPS'
      });
      setActiveSession(res.session);
      setFieldStatusMsg(`Started consented session ${res.session.sessionCode} (${vehicleCategory}).`);
      await loadData(activeCorridor?._id);
    } catch (err) {
      setFieldStatusMsg(err.response?.data?.error || err.message);
    }
  };

  const handleStopFieldSession = async () => {
    if (!activeSession?._id) return;
    try {
      await v10Api.stopFieldSession(activeSession._id);
      setFieldStatusMsg(`Stopped session ${activeSession.sessionCode}.`);
      setActiveSession(null);
      await loadData(activeCorridor?._id);
    } catch (err) {
      setFieldStatusMsg(err.response?.data?.error || err.message);
    }
  };

  const handleRecordObservation = async (e) => {
    e.preventDefault();
    try {
      const res = await v10Api.recordFieldObservation({
        sessionId: activeSession?._id || null,
        journeyId: activeSession?.sessionCode || `JRN-MAN-${Date.now().toString(36)}`,
        corridorId: activeCorridor?._id || null,
        vehicleCategory,
        sourceType: manualForm.manualReferenceSpeedKmh ? 'AUTHORISED_RADAR' : 'CONSENTED_SMARTPHONE_GPS',
        ...manualForm
      });
      setFieldStatusMsg(
        `Recorded ${res.observation.observationCode} (${res.observation.observedSpeedKmh} km/h -> ${res.observation.segmentCode || 'nearest rural road'}).`
      );
      await loadData(activeCorridor?._id);
    } catch (err) {
      const reasons = err.response?.data?.rejectionReasons?.join(', ');
      setFieldStatusMsg(`Observation rejected: ${reasons || err.response?.data?.error || err.message}`);
    }
  };

  const handleImportCsv = async (e) => {
    e.preventDefault();
    if (!csvImportText.trim()) return;
    try {
      const res = await v10Api.importFieldCsv({
        corridorId: activeCorridor?._id || null,
        csvContent: csvImportText
      });
      setFieldStatusMsg(
        `CSV Import complete: Accepted ${res.acceptedCount}, Rejected ${res.rejectedCount}.`
      );
      setCsvImportText('');
      await loadData(activeCorridor?._id);
    } catch (err) {
      setFieldStatusMsg(err.response?.data?.error || err.message);
    }
  };

  const handleDeleteJourney = async (journeyId) => {
    try {
      const res = await v10Api.deleteFieldJourney(journeyId);
      setFieldStatusMsg(`Deleted ${res.deletedObservations} observation(s) for journey ${journeyId}.`);
      await loadData(activeCorridor?._id);
    } catch (err) {
      setFieldStatusMsg(err.response?.data?.error || err.message);
    }
  };

  const contZones = zoneData?.continuousSpeedZones || [];
  const transZones = v10Transitions.length > 0 ? v10Transitions : zoneData?.transitionZones || [];
  const activeExample =
    pilotExamples.find((e) => e.exampleKey === selectedExampleKey) || pilotExamples[0] || null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Gauge className="w-5 h-5 text-cyan-400" />
            <h1 className="text-lg font-bold text-slate-50">
              Module 1 — Advanced Rural Speed Intelligence, Transitions &amp; Field Collection
            </h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              V10 PHASE 1
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Configurable contextual speed assessment, 6 separated speed categories, bilingual (EN/TA) transition warnings, 6 genuine rural pilot examples, and consented field data collection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs">
            {SUB_TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-2.5 py-1.5 rounded-md font-semibold flex items-center gap-1.5 transition ${
                  subTab === id ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleLiveRuralProbe}
            disabled={probingLive}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${probingLive ? 'animate-spin' : ''}`} />
            <span>Run Live Rural Probe</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Rural Segments Tested" value={trafficAudit?.segmentsTested ?? '—'} sub={trafficAudit?.provider || 'TomTom Flow v4'} />
        <StatCard
          label="Genuine Live Coverage"
          value={trafficAudit?.segmentsWithLiveCoverage ?? '—'}
          sub="Within 90m polyline snap gate"
          accent="text-emerald-300"
        />
        <StatCard
          label="Missing Rural Coverage"
          value={trafficAudit?.missingCoveragePct != null ? `${trafficAudit.missingCoveragePct}%` : '—'}
          sub={`${trafficAudit?.missingCoverageCount ?? 0} roads -> LIVE_TRAFFIC_UNAVAILABLE`}
          accent="text-amber-300"
        />
        <StatCard
          label="Continuous Speed Zones"
          value={contZones.length}
          sub={`${transZones.length} transition zones detected`}
          accent="text-cyan-300"
        />
      </div>

      {/* TAB 1: ZONES & TRANSITIONS */}
      {subTab === 'zones' && (
        <>
          <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-100">
                  Continuous Rural Speed Zones (Suppressing 100m Oscillation)
                </h2>
                <p className="text-[11px] text-slate-400">
                  Adjacent 100m analysis segments are consolidated into driver-credible zones ({activeCorridor?.name}).
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                CONTEXTUAL ADVISORY BENCHMARKS — NOT LEGAL SPEED LIMITS
              </span>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={contZones}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.3} />
                  <XAxis dataKey="zoneCode" tick={{ fill: '#64748b', fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 11 }} unit=" km/h" />
                  <Tooltip />
                  <Bar dataKey="recommendedZoneBenchmarkKmh" name="Advisory Benchmark (km/h)" fill="#0891b2" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-2.5">
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-amber-400" />
                <span>Highway-to-Village &amp; Road Characteristic Transitions ({transZones.length})</span>
              </h2>
              <div className="space-y-2 max-h-[360px] overflow-y-auto">
                {transZones.map((tz) => (
                  <div key={tz.transitionCode} className="rounded-lg border border-slate-800 bg-[#0B1220] p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-amber-300">{tz.settlementName}</span>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30">
                        {tz.upstreamBenchmarkKmh} &rarr; {tz.downstreamBenchmarkKmh} km/h
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {tz.transitionType || 'HIGHWAY_TO_SETTLEMENT'} · Lead: {tz.distanceToHazardMetres || 150}m · Evidence: {tz.evidenceQuality || 'MODERATE'}
                    </div>
                    {tz.driverAdvanceWarning && (
                      <div className="rounded bg-slate-950/70 border border-slate-800 p-2 text-[11px] space-y-0.5">
                        <div className="text-slate-100"><strong>EN:</strong> {tz.driverAdvanceWarning.en}</div>
                        <div className="text-cyan-300"><strong>தமிழ்:</strong> {tz.driverAdvanceWarning.ta}</div>
                      </div>
                    )}
                    <div className="text-[11px] text-slate-300">
                      <strong>Authority Review:</strong> {tz.candidateGatewayTreatments?.[0]}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-2.5">
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
                <Radio className="w-4 h-4 text-emerald-400" />
                <span>Rural TomTom Traffic Coverage Verification Log</span>
              </h2>
              <div className="space-y-1.5 max-h-[360px] overflow-y-auto text-xs">
                {(trafficAudit?.probes || []).map((p, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-200">{p.roadName || p.segmentCode}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{p.alignmentRole || p.roadClass}</div>
                    </div>
                    <div className="text-right">
                      {p.trafficAvailable ? (
                        <>
                          <div className="font-mono font-bold text-emerald-300">
                            {p.currentSpeedKmh} km/h <span className="text-[10px] text-slate-400">(FF {p.freeFlowSpeedKmh})</span>
                          </div>
                          <div className="text-[9px] text-slate-400">Conf: {p.confidence ?? '—'}</div>
                        </>
                      ) : (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                          LIVE_TRAFFIC_UNAVAILABLE
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: SECTION 12 — 6 GENUINE RURAL PILOT DEMONSTRATION EXAMPLES */}
      {subTab === 'pilot' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-2">
            <div className="text-xs font-semibold text-slate-300">
              Automatically Discovered Genuine Rural Examples ({pilotExamples.length})
            </div>
            {pilotExamples.map((ex) => (
              <button
                key={ex.exampleKey}
                type="button"
                onClick={() => {
                  setSelectedExampleKey(ex.exampleKey);
                  if (ex.corridorId && ex.corridorId !== activeCorridorId) {
                    selectCorridor(ex.corridorId);
                  }
                }}
                className={`w-full text-left rounded-xl border p-3 transition ${
                  activeExample?.exampleKey === ex.exampleKey
                    ? 'border-cyan-500 bg-cyan-950/20'
                    : 'border-slate-800 bg-[#111C2E] hover:border-cyan-500/40'
                }`}
              >
                <div className="text-xs font-bold text-slate-100">{ex.title}</div>
                <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                  {ex.segmentCode} · {ex.corridorName.split(' ')[0]} · km {ex.chainageKm}
                </div>
                <div className="flex items-center justify-between text-[10px] mt-1.5">
                  <span className="text-cyan-300 font-semibold">
                    Advisory: {ex.dayVsNightComparison?.daytimeAdvisoryKmh} km/h (Day) / {ex.dayVsNightComparison?.nighttimeAdvisoryKmh} km/h (Night)
                  </span>
                  <span className="font-mono text-slate-400">{ex.uncertaintyAssessment?.confidenceClass}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8">
            {activeExample ? (
              <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-100">{activeExample.title}</h2>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      Segment {activeExample.segmentCode} · {activeExample.corridorName} · Class: {activeExample.roadClassification} · Coords: [{activeExample.coordinates?.[1]?.toFixed(5)}, {activeExample.coordinates?.[0]?.toFixed(5)}]
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300">
                    {activeExample.uncertaintyAssessment?.assessmentStatus}
                  </span>
                </div>

                {/* 6 Separated Speed Categories Table (Section 4) */}
                <div>
                  <h3 className="text-xs font-semibold text-cyan-300 mb-2">
                    Six Separated Speed Categories &amp; Provenance Metadata
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] text-left">
                      <thead className="text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-1.5 pr-2">Category</th>
                          <th className="py-1.5 pr-2">Speed</th>
                          <th className="py-1.5 pr-2">Type</th>
                          <th className="py-1.5 pr-2">Freshness</th>
                          <th className="py-1.5">Evidence / Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {[
                          ['1. Authority/Field Verified Limit', activeExample.speedEvidence?.verifiedLegalPostedSpeedLimit],
                          ['2. OSM Recorded Limit', activeExample.speedEvidence?.mapRecordedSpeedLimit],
                          ['3. Smartphone GPS Speed', activeExample.speedEvidence?.currentSmartphoneGpsSpeed],
                          ['4. Live Provider Traffic', activeExample.speedEvidence?.providerReportedTrafficSpeed],
                          ['5. Predicted Operating Speed', activeExample.speedEvidence?.estimatedOperatingSpeedDistribution],
                          ['6. Contextual Advisory Benchmark', activeExample.speedEvidence?.candidateSafetyBenchmark]
                        ].map(([label, obj]) => (
                          <tr key={label}>
                            <td className="py-1.5 pr-2 font-semibold text-slate-100">{label}</td>
                            <td className="py-1.5 pr-2 font-mono font-bold text-emerald-300">
                              {obj?.valueKmh != null ? `${obj.valueKmh} km/h` : 'UNAVAILABLE'}
                            </td>
                            <td className="py-1.5 pr-2 font-mono text-slate-300">{obj?.classification || '—'}</td>
                            <td className="py-1.5 pr-2 font-mono text-slate-400">{obj?.dataFreshness || '—'}</td>
                            <td className="py-1.5 text-slate-400">{obj?.source || obj?.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Why This Recommendation + Day vs Night */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-3 space-y-1.5">
                    <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Why this recommendation?</span>
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-300">
                      {(activeExample.explainability?.contributingRiskFactors || []).slice(0, 5).map((f, i) => (
                        <li key={i}>{f.factor}</li>
                      ))}
                    </ul>
                    {(activeExample.explainability?.missingInformation || []).length > 0 && (
                      <div className="text-[10px] text-amber-300 pt-1">
                        <strong>Missing (UNKNOWN):</strong> {activeExample.explainability.missingInformation.slice(0, 4).join(', ')}
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-3 space-y-2">
                    <div className="font-semibold text-slate-100">Day vs Night Comparison &amp; Authority Action</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded border border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400 flex items-center gap-1"><Sun className="w-3 h-3 text-amber-400" /> Daytime</div>
                        <div className="text-base font-bold font-mono text-emerald-300">{activeExample.dayVsNightComparison?.daytimeAdvisoryKmh} km/h</div>
                      </div>
                      <div className="rounded border border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400 flex items-center gap-1"><Moon className="w-3 h-3 text-cyan-400" /> Nighttime</div>
                        <div className="text-base font-bold font-mono text-amber-300">{activeExample.dayVsNightComparison?.nighttimeAdvisoryKmh} km/h</div>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-300">
                      <strong>Lighting:</strong> {activeExample.dayVsNightComparison?.lightingStatus} · <strong>Intervention:</strong> {activeExample.relevantAuthorityIntervention}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-8 text-center text-xs text-slate-400">
                Loading genuine Villupuram &amp; SH-58 rural pilot examples...
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SECTION 11 — INTEGRATED FIELD DATA COLLECTION WORKSPACE */}
      {subTab === 'field' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Session Controls & Manual / GPS Observation Entry */}
            <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="text-sm font-bold text-slate-100">
                  Consented Field Speed Observation Session
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300">
                  {fieldSummary.distinctIndependentJourneys} Independent Journey(s) · {fieldSummary.totalObservations} Valid Row(s)
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Multiple GPS pings sharing one <code className="font-mono">journey_id</code> are grouped into a single independent vehicle journey. No personal identities are collected.
              </p>

              <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-3 space-y-2.5">
                <label className="flex items-start gap-2 cursor-pointer text-[11px] text-slate-200">
                  <input
                    type="checkbox"
                    checked={fieldConsent}
                    onChange={(e) => setFieldConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I grant explicit consent to record anonymised GPS coordinates, timestamp, accuracy, and vehicle speed for rural road safety validation.
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Field Vehicle Category"
                    value={vehicleCategory}
                    onChange={(e) => setVehicleCategory(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                  >
                    <option value="TWO_WHEELER">Two-Wheeler</option>
                    <option value="AUTO_RICKSHAW">Auto-Rickshaw</option>
                    <option value="CAR_LMV">Car / LMV</option>
                    <option value="LCV">Light Commercial Vehicle</option>
                    <option value="BUS_TRUCK">Bus / Truck</option>
                    <option value="TRACTOR_AGRI">Agricultural Tractor</option>
                  </select>

                  {!activeSession ? (
                    <button
                      type="button"
                      onClick={handleStartFieldSession}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5" /> Start Observation Session
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopFieldSession}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold flex items-center gap-1"
                    >
                      <Square className="w-3.5 h-3.5" /> Stop ({activeSession.sessionCode})
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleRecordObservation} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400">Latitude</label>
                  <input
                    value={manualForm.latitude}
                    onChange={(e) => setManualForm({ ...manualForm, latitude: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Longitude</label>
                  <input
                    value={manualForm.longitude}
                    onChange={(e) => setManualForm({ ...manualForm, longitude: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Observed Speed (km/h)</label>
                  <input
                    value={manualForm.observedSpeedKmh}
                    onChange={(e) => setManualForm({ ...manualForm, observedSpeedKmh: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Manual Radar/Ref (km/h)</label>
                  <input
                    value={manualForm.manualReferenceSpeedKmh}
                    onChange={(e) => setManualForm({ ...manualForm, manualReferenceSpeedKmh: e.target.value })}
                    placeholder="Optional"
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">GPS Accuracy (m)</label>
                  <input
                    value={manualForm.gpsAccuracyMetres}
                    onChange={(e) => setManualForm({ ...manualForm, gpsAccuracyMetres: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Daylight</label>
                  <select
                    value={manualForm.daylightCondition}
                    onChange={(e) => setManualForm({ ...manualForm, daylightCondition: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1"
                  >
                    <option value="DAYTIME">DAYTIME</option>
                    <option value="TWILIGHT">TWILIGHT</option>
                    <option value="NIGHTTIME">NIGHTTIME</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="col-span-2 sm:col-span-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
                >
                  Record Timestamped Field Speed Observation
                </button>
              </form>

              {fieldStatusMsg && (
                <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/20 px-3 py-2 text-[11px] text-cyan-200">
                  {fieldStatusMsg}
                </div>
              )}
            </div>

            {/* CSV Template, Import, Export & Journey Deletion */}
            <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111C2E] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="text-sm font-bold text-slate-100">CSV Template, Bulk Import &amp; Export</h2>
                <div className="flex items-center gap-2">
                  <a
                    href={v10Api.fieldTemplateUrl()}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/60 text-[11px] font-medium flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-400" /> CSV Template
                  </a>
                  <a
                    href={v10Api.fieldExportCsvUrl()}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-emerald-500/60 text-[11px] font-medium flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" /> Export CSV
                  </a>
                </div>
              </div>

              <form onSubmit={handleImportCsv} className="space-y-2">
                <textarea
                  rows={4}
                  value={csvImportText}
                  onChange={(e) => setCsvImportText(e.target.value)}
                  placeholder="journey_id,timestamp_iso,latitude,longitude,observed_speed_kmh,manual_ref_speed_kmh,vehicle_category,gps_accuracy_m,source_type,daylight_condition,weather_condition"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-[11px] font-mono"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" /> Validate &amp; Import Field CSV
                </button>
              </form>

              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                <div className="text-[11px] font-semibold text-slate-300">
                  Recorded Anonymised Journeys &amp; Observations ({fieldObservations.length})
                </div>
                {fieldObservations.slice(0, 8).map((o) => (
                  <div key={o._id} className="rounded border border-slate-800 bg-[#0B1220] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <div>
                      <span className="font-mono font-semibold text-cyan-300">{o.journeyId}</span> ·{' '}
                      <strong>{o.observedSpeedKmh} km/h</strong> ({o.vehicleCategory}) · {o.segmentCode || 'Unmatched'}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteJourney(o.journeyId)}
                      title="Delete journey observations"
                      className="text-slate-400 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, sub, accent = 'text-slate-100' }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-3.5">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className={`text-xl font-bold font-mono mt-1 ${accent}`}>{value}</div>
      <div className="text-[10px] text-slate-500 mt-0.5">{sub}</div>
    </div>
  );
}
