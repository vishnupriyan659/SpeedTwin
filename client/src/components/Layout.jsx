import React, { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  Map,
  ClipboardCheck,
  Sliders,
  Database,
  FlaskConical,
  FileText,
  Settings,
  AlertTriangle,
  ShieldAlert,
  RefreshCw,
  Plus
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { PROVENANCE_META, TIER_LABELS } from '../utils/formatters.js';
import { corridorApi } from '../api/client.js';

const NAV_ITEMS = [
  { to: '/', label: 'Corridor Map', icon: Map },
  { to: '/verification', label: 'Verification Queue', icon: ClipboardCheck },
  { to: '/scenarios', label: 'Scenarios & Budget', icon: Sliders },
  { to: '/datasets', label: 'Datasets & Ingestion', icon: Database },
  { to: '/validation', label: 'Scientific Validation', icon: FlaskConical },
  { to: '/reports', label: 'Reports & Audit', icon: FileText },
  { to: '/settings', label: 'Settings & Rules', icon: Settings }
];

export default function Layout({ children }) {
  const {
    corridors,
    activeCorridorId,
    selectCorridor,
    mapBundle,
    reviewerRole,
    setRole,
    errorMessage,
    clearError,
    busyMessage,
    fetchCorridors
  } = useAppStore();

  const [showNewCorridorModal, setShowNewCorridorModal] = useState(false);
  const [newCorr, setNewCorr] = useState({
    name: '',
    highwayRef: '',
    stateRegion: 'Tamil Nadu, India',
    bboxText: '79.500,11.900,79.575,11.945',
    fetchLiveOsm: false
  });
  const [creating, setCreating] = useState(false);

  const activeCorridor =
    mapBundle?.corridor || corridors.find((c) => c._id === activeCorridorId) || null;
  const provMeta =
    PROVENANCE_META[activeCorridor?.provenanceMode || 'CACHED_REAL_DATA'] ||
    PROVENANCE_META.CACHED_REAL_DATA;
  const isSynthetic = activeCorridor?.provenanceMode === 'SYNTHETIC_DEMO';

  const handleCreateCorridor = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const bbox = newCorr.bboxText.split(',').map((v) => Number(v.trim()));
      const res = await corridorApi.create({
        name: newCorr.name,
        highwayRef: newCorr.highwayRef,
        stateRegion: newCorr.stateRegion,
        bbox,
        fetchLiveOsm: newCorr.fetchLiveOsm
      });
      setShowNewCorridorModal(false);
      setNewCorr({
        name: '',
        highwayRef: '',
        stateRegion: 'Tamil Nadu, India',
        bboxText: '79.500,11.900,79.575,11.945',
        fetchLiveOsm: false
      });
      await fetchCorridors(res.corridor?._id);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#070c18] text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#0b1220]/95 backdrop-blur">
        <div className="max-w-[1600px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-bold text-sm">
              ST7
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold tracking-tight text-slate-50 text-base">
                  SpeedTwin v7
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-emerald-400 border border-slate-700">
                  INDIA · IRC/MoRTH
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-tight">
                Safer Speeds Through Evidence, Intelligence &amp; Action
              </p>
            </div>
          </Link>

          {/* Corridor Selector & Provenance Badges */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Active Highway Corridor"
                value={activeCorridorId || ''}
                onChange={(e) => selectCorridor(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-100 focus:outline-none focus:border-emerald-500 max-w-[340px]"
              >
                {corridors.length === 0 && <option value="">Loading corridors...</option>}
                {corridors.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.highwayRef ? `[${c.highwayRef}] ` : ''}
                    {c.name} ({c.totalLengthKm} km)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowNewCorridorModal(true)}
                title="Ingest New Corridor from OSM BBox"
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-emerald-500/60 text-slate-300 hover:text-emerald-300 transition"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {activeCorridor && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border bg-slate-900 border-slate-700 text-slate-200">
                  {TIER_LABELS[activeCorridor.evidenceTier] || 'Tier 0'}
                </span>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${provMeta.badgeClass}`}
                >
                  {provMeta.label}
                </span>
              </div>
            )}

            <select
              aria-label="Reviewer Role"
              value={reviewerRole}
              onChange={(e) =>
                setRole(
                  e.target.value,
                  e.target.value === 'viewer'
                    ? 'Read-Only Observer'
                    : e.target.value === 'authority_reviewer'
                      ? 'NHAI / State PWD Reviewer'
                      : 'Highway Safety Engineer'
                )
              }
              className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-300 focus:outline-none focus:border-emerald-500"
            >
              <option value="engineer">Role: Safety Engineer</option>
              <option value="authority_reviewer">Role: PWD/NHAI Reviewer</option>
              <option value="viewer">Role: Read-Only Viewer</option>
            </select>
          </div>
        </div>

        {/* Navigation Strip */}
        <nav className="max-w-[1600px] mx-auto px-4 flex items-center gap-1 overflow-x-auto border-t border-slate-800/70">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition ${
                  isActive
                    ? 'border-emerald-400 text-emerald-300 bg-emerald-500/5'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                }`
              }
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Non-Dismissible Synthetic Demo Banner */}
        {isSynthetic && (
          <div className="bg-purple-950/90 border-t border-purple-500/50 px-4 py-1.5 text-xs text-purple-100 flex items-center justify-center gap-2">
            <AlertTriangle className="w-4 h-4 text-purple-300 shrink-0" />
            <span>
              <strong>SYNTHETIC DEMO MODE ACTIVE:</strong> Operating-speed observations on this corridor are
              generated demonstration probes — NOT real traffic measurements. Real-world speed validation remains withheld.
            </span>
          </div>
        )}

        {busyMessage && (
          <div className="bg-cyan-950/80 border-t border-cyan-500/40 px-4 py-1.5 text-xs text-cyan-200 flex items-center justify-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>{busyMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="bg-red-950/90 border-t border-red-500/50 px-4 py-1.5 text-xs text-red-200 flex items-center justify-between">
            <span>Error: {errorMessage}</span>
            <button onClick={clearError} className="underline text-red-100 ml-4">
              Dismiss
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 py-4">{children}</main>

      {/* Mandatory Engineering Screening Disclaimer Footer */}
      <footer className="border-t border-slate-800/80 bg-[#090f1d] py-3 px-4 text-[11px] text-slate-400">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>Engineering Screening Notice:</strong> SpeedTwin v7 outputs are preliminary decision-support
              screening indicators (not crash predictions or enforceable statutory speed limits). Field verification and
              NHAI / State PWD engineering sign-off are mandatory.
            </span>
          </div>
          <span className="text-slate-500">
            Map &amp; network geometry © OpenStreetMap contributors (ODbL 1.0)
          </span>
        </div>
      </footer>

      {/* New Corridor Modal */}
      {showNewCorridorModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-md w-full p-5 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-100 mb-1">
              Ingest Highway Corridor from OpenStreetMap
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Provide a bounding box [minLng, minLat, maxLng, maxLat] to stitch and run the 18-stage pipeline.
            </p>
            <form onSubmit={handleCreateCorridor} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Corridor Name</label>
                <input
                  required
                  value={newCorr.name}
                  onChange={(e) => setNewCorr({ ...newCorr, name: e.target.value })}
                  placeholder="e.g., NH-32 Tindivanam Bypass Screening"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Highway Ref</label>
                  <input
                    value={newCorr.highwayRef}
                    onChange={(e) => setNewCorr({ ...newCorr, highwayRef: e.target.value })}
                    placeholder="NH-332 / SH-58"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Region</label>
                  <input
                    value={newCorr.stateRegion}
                    onChange={(e) => setNewCorr({ ...newCorr, stateRegion: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Bounding Box (minLng, minLat, maxLng, maxLat)
                </label>
                <input
                  required
                  value={newCorr.bboxText}
                  onChange={(e) => setNewCorr({ ...newCorr, bboxText: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={newCorr.fetchLiveOsm}
                  onChange={(e) => setNewCorr({ ...newCorr, fetchLiveOsm: e.target.checked })}
                />
                Force live OSM refresh (uses Overpass / OSM v0.6 API)
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewCorridorModal(false)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                >
                  {creating ? 'Ingesting & Analysing...' : 'Create & Analyse'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
