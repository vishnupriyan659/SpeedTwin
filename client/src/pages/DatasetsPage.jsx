import React, { useEffect, useState } from 'react';
import { Database, Upload, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { datasetApi, corridorApi, v9Api } from '../api/client.js';

export default function DatasetsPage() {
  const { activeCorridorId, mapBundle, fetchCorridors, setBusyMessage } = useAppStore();
  const corridor = mapBundle?.corridor;
  const segments = mapBundle?.segments || [];
  const cov = corridor?.coverageSummary || {};

  const [datasets, setDatasets] = useState([]);
  const [mapillary, setMapillary] = useState(null);

  const [speedCsv, setSpeedCsv] = useState('');
  const [speedFile, setSpeedFile] = useState(null);
  const [speedProv, setSpeedProv] = useState('OBSERVED');
  const [buildingText, setBuildingText] = useState('');
  const [anchorText, setAnchorText] = useState('');
  const [blackspotText, setBlackspotText] = useState('');
  const [crashJsonText, setCrashJsonText] = useState('');
  const [crashList, setCrashList] = useState([]);
  const [crashComparison, setCrashComparison] = useState(null);
  const [importStatus, setImportStatus] = useState(null);

  const loadDatasets = async () => {
    const [res, crashRes] = await Promise.all([
      datasetApi.list(activeCorridorId ? { corridorId: activeCorridorId } : {}),
      v9Api.listCrashes(activeCorridorId ? { corridorId: activeCorridorId } : {}).catch(() => ({ crashes: [] }))
    ]);
    setDatasets(res.datasets || []);
    setMapillary(res.mapillaryStatus || null);
    setCrashList(crashRes.crashes || []);
    setCrashComparison(crashRes.comparison || null);
  };

  useEffect(() => {
    loadDatasets();
  }, [activeCorridorId]);

  const loadSampleProbeCsv = () => {
    if (segments.length === 0) return;
    const rows = ['latitude,longitude,speed_kmh,vehicle_type,timestamp,source'];
    segments.slice(0, 12).forEach((s, idx) => {
      const [lng, lat] = s.centroid.coordinates;
      const spd = s.primaryContext === 'school_zone' ? 58 + (idx % 5) : 68 + (idx % 7);
      rows.push(
        `${lat.toFixed(6)},${lng.toFixed(6)},${spd},car_m1,${new Date(
          Date.now() - idx * 60000
        ).toISOString()},Field_Radar_Sample`
      );
    });
    setSpeedCsv(rows.join('\n'));
  };

  const handleImportSpeeds = async (e) => {
    e.preventDefault();
    if (!activeCorridorId) return;
    setBusyMessage('Snapping & validating GPS speed observations via Turf.js...');
    try {
      let res;
      if (speedFile) {
        const fd = new FormData();
        fd.append('corridorId', activeCorridorId);
        fd.append('provenanceStatus', speedProv);
        fd.append('file', speedFile);
        res = await datasetApi.importSpeeds(fd, true);
      } else {
        res = await datasetApi.importSpeeds({
          corridorId: activeCorridorId,
          csvContent: speedCsv,
          provenanceStatus: speedProv,
          reanalyseAfterImport: true
        });
      }
      setImportStatus(
        `Speed Import: Accepted ${res.acceptedCount} / ${res.totalRows} rows (Rejected: ${res.rejectedCount}).`
      );
      await fetchCorridors(activeCorridorId);
      await loadDatasets();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportBuildings = async (e) => {
    e.preventDefault();
    if (!activeCorridorId || !buildingText.trim()) return;
    setBusyMessage('Importing external building footprints & recomputing frontage...');
    try {
      const res = await datasetApi.importBuildings({
        corridorId: activeCorridorId,
        content: buildingText,
        format: buildingText.trim().startsWith('{') ? 'geojson' : 'csv',
        sourceName: 'Google Open Buildings / Overture Import'
      });
      setImportStatus(`Imported ${res.importedCount} building footprints.`);
      await fetchCorridors(activeCorridorId);
      await loadDatasets();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportAnchors = async (e) => {
    e.preventDefault();
    if (!activeCorridorId || !anchorText.trim()) return;
    setBusyMessage('Integrating traffic volume anchors...');
    try {
      const res = await datasetApi.importTrafficAnchors({
        corridorId: activeCorridorId,
        content: anchorText,
        format: anchorText.trim().startsWith('[') || anchorText.trim().startsWith('{') ? 'json' : 'csv'
      });
      setImportStatus(`Imported ${res.importedCount} traffic volume anchors (Tier ${res.evidenceTier}).`);
      await fetchCorridors(activeCorridorId);
      await loadDatasets();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportBlackspots = async (e) => {
    e.preventDefault();
    if (!activeCorridorId || !blackspotText.trim()) return;
    try {
      const res = await datasetApi.importBlackspots({
        corridorId: activeCorridorId,
        content: blackspotText,
        format: blackspotText.trim().startsWith('[') || blackspotText.trim().startsWith('{') ? 'json' : 'csv'
      });
      setImportStatus(`Imported ${res.importedCount} verified blackspot coordinates.`);
      await fetchCorridors(activeCorridorId);
      await loadDatasets();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  const handleImportHistoricalCrashes = async (e) => {
    e.preventDefault();
    if (!activeCorridorId || !crashJsonText.trim()) return;
    try {
      let parsed = [];
      if (crashJsonText.trim().startsWith('[')) {
        parsed = JSON.parse(crashJsonText);
      } else {
        const lines = crashJsonText.trim().split(/\r?\n/).filter(Boolean);
        for (const ln of lines) {
          if (ln.toLowerCase().startsWith('latitude')) continue;
          const [lat, lng, sev, dt, notes] = ln.split(',').map((x) => x?.trim());
          parsed.push({
            latitude: Number(lat),
            longitude: Number(lng),
            reportedSeverity: sev || 'SERIOUS_INJURY',
            occurredAt: dt || undefined,
            notes: notes || ''
          });
        }
      }
      const res = await v9Api.importCrashes({
        corridorId: activeCorridorId,
        sourceDataset: 'Authorised Rural Police / MoRTH Crash Register Import',
        records: parsed
      });
      setImportStatus(`Imported ${res.importedCount} authorised historical crash record(s).`);
      setCrashJsonText('');
      await loadDatasets();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  const handleSyntheticToggle = async () => {
    if (!corridor) return;
    const isSynth = corridor.provenanceMode === 'SYNTHETIC_DEMO';
    setBusyMessage('Updating synthetic demo probe layer...');
    try {
      await corridorApi.toggleSyntheticDemo(corridor._id, isSynth ? 'clear' : 'enable');
      await fetchCorridors(corridor._id);
      await loadDatasets();
    } finally {
      setBusyMessage(null);
    }
  };

  const covDimensions = [
    ['Road Network (OSM)', cov.roadNetwork],
    ['Building Footprints', cov.buildingFootprints],
    ['Schools & Hospitals', cov.institutions],
    ['Street Imagery (Mapillary)', cov.streetImagery || mapillary?.status],
    ['Posted Speed Limits', cov.postedSpeedLimits],
    ['Traffic-Volume Anchors', cov.trafficVolume],
    ['Observed Vehicle Speeds', cov.operatingSpeeds],
    ['Reference Validation', cov.independentValidation]
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-xl p-4">
        <div>
          <h1 className="text-base font-bold text-slate-50 flex items-center gap-2">
            <Database className="w-4 h-4 text-cyan-400" />
            Dataset Availability Gate &amp; Ingestion Adapters
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Every source tracks explicit provenance, licence, completeness, and limitations. Missing data is
            never fabricated.
          </p>
        </div>
        {corridor && (
          <button
            onClick={handleSyntheticToggle}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-purple-500/50 bg-purple-600/20 text-purple-200 hover:bg-purple-600/35"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {corridor.provenanceMode === 'SYNTHETIC_DEMO'
              ? 'Clear Synthetic Demo Data'
              : 'Load Clearly-Labelled Synthetic Demo'}
          </button>
        )}
      </div>

      {importStatus && (
        <div className="rounded-lg bg-emerald-950/50 border border-emerald-500/50 px-4 py-2 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{importStatus}</span>
        </div>
      )}

      {/* 8-Dimension Coverage Gate */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {covDimensions.map(([name, status]) => (
          <div key={name} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <div className="text-[11px] text-slate-400">{name}</div>
            <div
              className={`text-xs font-bold mt-1 ${
                status === 'AVAILABLE'
                  ? 'text-emerald-400'
                  : status === 'PARTIALLY_AVAILABLE'
                    ? 'text-amber-400'
                    : 'text-slate-400'
              }`}
            >
              {status || 'UNAVAILABLE'}
            </div>
          </div>
        ))}
      </div>

      {/* Importers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleImportSpeeds}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              Import GPS Probe / Spot Speed CSV (Turf.js Map-Matcher)
            </h3>
            <button
              type="button"
              onClick={loadSampleProbeCsv}
              className="text-[11px] text-cyan-300 hover:underline"
            >
              Generate Sample Format
            </button>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <input
              type="file"
              accept=".csv"
              onChange={(e) => setSpeedFile(e.target.files?.[0] || null)}
              className="text-xs text-slate-300"
            />
            <select
              value={speedProv}
              onChange={(e) => setSpeedProv(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs"
            >
              <option value="OBSERVED">OBSERVED (Real Traffic)</option>
              <option value="SYNTHETIC">SYNTHETIC (Demo)</option>
            </select>
          </div>
          <textarea
            rows={4}
            value={speedCsv}
            onChange={(e) => setSpeedCsv(e.target.value)}
            placeholder="latitude,longitude,speed_kmh,vehicle_type,timestamp,source"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs font-mono text-slate-200"
          />
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
          >
            Upload &amp; Re-run Speed Fusion
          </button>
        </form>

        <div className="space-y-4">
          <form
            onSubmit={handleImportBuildings}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2"
          >
            <h3 className="text-xs font-semibold text-slate-100">
              Import Google Open Buildings / Overture Footprints (GeoJSON or CSV)
            </h3>
            <textarea
              rows={2}
              value={buildingText}
              onChange={(e) => setBuildingText(e.target.value)}
              placeholder='latitude,longitude,area_in_meters,confidence OR GeoJSON FeatureCollection'
              className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-xs font-mono text-slate-200"
            />
            <button
              type="submit"
              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-100"
            >
              Import Building Footprints
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <form
              onSubmit={handleImportAnchors}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2"
            >
              <h4 className="text-xs font-semibold text-slate-100">FASTag / Traffic Anchors</h4>
              <textarea
                rows={2}
                value={anchorText}
                onChange={(e) => setAnchorText(e.target.value)}
                placeholder="plazaName,latitude,longitude,aadt"
                className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-[11px] font-mono"
              />
              <button type="submit" className="px-3 py-1 rounded bg-slate-800 text-xs">
                Import Anchors
              </button>
            </form>

            <form
              onSubmit={handleImportBlackspots}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2"
            >
              <h4 className="text-xs font-semibold text-slate-100">Verified Blackspots</h4>
              <textarea
                rows={2}
                value={blackspotText}
                onChange={(e) => setBlackspotText(e.target.value)}
                placeholder="name,latitude,longitude,source"
                className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-[11px] font-mono"
              />
              <button type="submit" className="px-3 py-1 rounded bg-slate-800 text-xs">
                Import Blackspots
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Historical Crash Intelligence & Retrospective Corroboration (Section 12) */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-amber-300">
              Authorised Historical Crash Records &amp; Retrospective Flagged-Segment Alignment
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {crashComparison?.methodologicalNote ||
                'Historical crash records serve as retrospective corroborating evidence only — NOT proof of future accident prediction. TomTom congestion/closures are excluded.'}
            </p>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200">
            Authorised Crashes: {crashList.length} · Coinciding with Flagged Segments:{' '}
            {crashComparison?.coincidingWithFlaggedSegments ?? 0}
          </span>
        </div>

        <form onSubmit={handleImportHistoricalCrashes} className="space-y-2">
          <textarea
            rows={2}
            value={crashJsonText}
            onChange={(e) => setCrashJsonText(e.target.value)}
            placeholder="latitude,longitude,reportedSeverity,occurredAt,notes (or JSON array of authorised crash records)"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-xs font-mono text-slate-200"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white"
          >
            Import Authorised Historical Crash Records
          </button>
        </form>
      </div>

      {/* Dataset Provenance Registry */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="text-xs font-semibold text-slate-100 mb-3">
          Registered Dataset Provenance Ledger ({datasets.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-[11px] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 pr-3">Dataset Name</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Provenance</th>
                <th className="py-2 pr-3">Licence</th>
                <th className="py-2 pr-3 text-right">Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {datasets.map((d) => (
                <tr key={d._id}>
                  <td className="py-2 pr-3 font-medium text-slate-100">{d.name}</td>
                  <td className="py-2 pr-3 font-mono text-slate-400">{d.category}</td>
                  <td className="py-2 pr-3 text-cyan-300">{d.provenanceMode}</td>
                  <td className="py-2 pr-3 text-slate-400">{d.licence}</td>
                  <td className="py-2 pr-3 text-right font-mono">{d.recordCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
