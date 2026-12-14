import React, { useEffect, useState } from 'react';
import { Settings, Save, BookOpen } from 'lucide-react';
import { settingsApi } from '../api/client.js';
import { useAppStore } from '../store/useAppStore.js';

export default function SettingsPage() {
  const { setBusyMessage } = useAppStore();
  const [config, setConfig] = useState(null);
  const [pack, setPack] = useState(null);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    settingsApi.get().then((res) => {
      setConfig(res.modelConfig);
      setPack(res.countryPack);
    });
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!config) return;
    setBusyMessage('Persisting ModelConfiguration & writing audit log...');
    setSavedBanner(false);
    try {
      const res = await settingsApi.update({
        monteCarloIterations: Number(config.monteCarloIterations),
        randomSeed: Number(config.randomSeed),
        segmentLengthMetres: Number(config.segmentLengthMetres),
        scoreWeights: config.scoreWeights,
        decisionThresholds: config.decisionThresholds
      });
      setConfig(res.modelConfig);
      setSavedBanner(true);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setBusyMessage(null);
    }
  };

  if (!config || !pack) {
    return <div className="py-12 text-center text-xs text-slate-400">Loading configuration...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
        <div>
          <h1 className="text-base font-bold text-slate-50 flex items-center gap-2">
            <Settings className="w-4 h-4 text-emerald-400" />
            Model Configuration, India Country Pack &amp; Assumptions Registry
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Active Pack: {pack.countryName} ({pack.packVersion}) · Model Tag: {config.versionTag}
          </p>
        </div>
        {savedBanner && (
          <span className="text-xs px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
            Configuration saved
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4"
        >
          <h2 className="text-xs font-semibold text-slate-100">Simulation &amp; Scoring Parameters</h2>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">MC Iterations</label>
              <input
                type="number"
                min={100}
                max={5000}
                value={config.monteCarloIterations}
                onChange={(e) => setConfig({ ...config, monteCarloIterations: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Random Seed</label>
              <input
                type="number"
                value={config.randomSeed}
                onChange={(e) => setConfig({ ...config, randomSeed: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Segment (m)</label>
              <input
                type="number"
                min={50}
                max={500}
                value={config.segmentLengthMetres}
                onChange={(e) => setConfig({ ...config, segmentLengthMetres: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-200">Composite Score Weights</div>
            {Object.entries(config.scoreWeights || {}).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-mono">{k}</span>
                <input
                  type="number"
                  step={0.02}
                  min={0}
                  max={1}
                  value={v}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      scoreWeights: { ...config.scoreWeights, [k]: Number(e.target.value) }
                    })
                  }
                  className="w-24 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-right"
                />
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
          >
            <Save className="w-3.5 h-3.5" /> Save Configuration
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <h2 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-cyan-400" />
              Explicit Assumptions Registry
            </h2>
            {(config.assumptionsRegistry || []).map((a) => (
              <div key={a.id} className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="font-mono font-bold text-emerald-300">
                    {a.id} · {a.domain}
                  </span>
                  <span className="text-[10px] text-amber-300 font-mono">{a.status}</span>
                </div>
                <p className="text-slate-300 mt-1">{a.assumption}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <h2 className="text-xs font-semibold text-slate-100">
              India Safe-Speed Screening Benchmark Rules ({pack.benchmarkRules?.length || 0})
            </h2>
            <div className="max-h-60 overflow-y-auto space-y-2">
              {(pack.benchmarkRules || []).map((r) => (
                <div key={r.ruleId} className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="font-semibold text-slate-100">{r.name}</span>
                    <span className="font-mono text-emerald-300">
                      {r.benchmarkUnseparatedKmh} / {r.benchmarkSeparatedKmh} km/h
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{r.guidelineReference}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
