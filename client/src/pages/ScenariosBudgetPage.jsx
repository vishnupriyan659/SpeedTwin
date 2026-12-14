import React, { useEffect, useState } from 'react';
import { Sliders, IndianRupee, AlertTriangle, Play } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid
} from 'recharts';
import { useAppStore } from '../store/useAppStore.js';
import { scenarioApi, budgetApi } from '../api/client.js';
import { formatINR } from '../utils/formatters.js';

export default function ScenariosBudgetPage() {
  const { activeCorridorId, mapBundle } = useAppStore();
  const segments = mapBundle?.segments || [];

  const [tab, setTab] = useState('scenario');
  const [treatments, setTreatments] = useState([]);

  // Scenario state
  const [selectedSegId, setSelectedSegId] = useState('');
  const [hypSpeed, setHypSpeed] = useState(65);
  const [pedSep, setPedSep] = useState('');
  const [crossing, setCrossing] = useState('');
  const [median, setMedian] = useState('');
  const [selectedTreatmentIds, setSelectedTreatmentIds] = useState([]);
  const [effPos, setEffPos] = useState(0.5);
  const [scenResult, setScenResult] = useState(null);
  const [runningScen, setRunningScen] = useState(false);

  // Budget state
  const [budgetINR, setBudgetINR] = useState(3500000);
  const [budgetResult, setBudgetResult] = useState(null);
  const [runningBudget, setRunningBudget] = useState(false);

  useEffect(() => {
    scenarioApi.listInterventions().then((res) => setTreatments(res.treatments || []));
  }, []);

  useEffect(() => {
    if (segments.length > 0 && !segments.some((s) => s._id === selectedSegId)) {
      const top = [...segments].sort(
        (a, b) =>
          (b.quickSummary?.safetyPriorityScore ?? 0) -
          (a.quickSummary?.safetyPriorityScore ?? 0)
      )[0];
      if (top) setSelectedSegId(top._id);
    }
  }, [segments]);

  const toggleTreatment = (id) => {
    setSelectedTreatmentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleEvaluateScenario = async (persist = false) => {
    if (!selectedSegId) return;
    setRunningScen(true);
    try {
      const mods = {
        hypotheticalOperatingSpeedKmh: hypSpeed ? Number(hypSpeed) : null
      };
      if (pedSep) mods.pedestrianSeparation = pedSep;
      if (crossing) mods.crossingFacility = crossing;
      if (median) mods.medianAvailable = median;

      const res = await scenarioApi.evaluate({
        segmentId: selectedSegId,
        name: `What-If Simulation (${selectedTreatmentIds.length} treatments)`,
        modifications: mods,
        selectedTreatmentIds,
        effectivenessPosition: Number(effPos),
        persistScenario: persist
      });
      setScenResult(res);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setRunningScen(false);
    }
  };

  const handleOptimiseBudget = async () => {
    if (!activeCorridorId) return;
    setRunningBudget(true);
    try {
      const res = await budgetApi.optimise({
        corridorId: activeCorridorId,
        budgetINR: Number(budgetINR),
        persistPlan: true
      });
      setBudgetResult(res);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setRunningBudget(false);
    }
  };

  const budgetChartData = budgetResult?.baselineComparisons
    ? [
        budgetResult.baselineComparisons.highestRiskFirst,
        budgetResult.baselineComparisons.lowestCostFirst,
        budgetResult.baselineComparisons.greedyBenefitPerCost,
        budgetResult.baselineComparisons.dynamicProgrammingOptimal
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-xl p-4">
        <div>
          <h1 className="text-base font-bold text-slate-50 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-emerald-400" />
            Hypothetical Engineering Simulator &amp; Budget Optimiser
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Compare counterfactual IRC interventions at segment level or solve constrained corridor budget
            allocation via Multiple-Choice Knapsack Dynamic Programming (MCKP).
          </p>
        </div>

        <div className="flex gap-2 text-xs">
          <button
            onClick={() => setTab('scenario')}
            className={`px-3 py-1.5 rounded-lg border font-medium ${
              tab === 'scenario'
                ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            }`}
          >
            What-If Segment Simulator
          </button>
          <button
            onClick={() => setTab('budget')}
            className={`px-3 py-1.5 rounded-lg border font-medium ${
              tab === 'budget'
                ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            }`}
          >
            Corridor Budget Optimiser (INR)
          </button>
        </div>
      </div>

      {tab === 'scenario' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Target Highway Segment</label>
              <select
                value={selectedSegId}
                onChange={(e) => setSelectedSegId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100"
              >
                {segments.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.segmentCode} · {s.primaryContext} · Score:{' '}
                    {s.quickSummary?.safetyPriorityScore ?? 'N/A'}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Hypothetical Operating Speed (km/h)
                </label>
                <input
                  type="number"
                  min={20}
                  max={130}
                  value={hypSpeed}
                  onChange={(e) => setHypSpeed(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Effectiveness Assumption ({Math.round(effPos * 100)}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={effPos}
                  onChange={(e) => setEffPos(Number(e.target.value))}
                  className="w-full accent-emerald-400 mt-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Ped. Separation</label>
                <select
                  value={pedSep}
                  onChange={(e) => setPedSep(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs"
                >
                  <option value="">(Keep current)</option>
                  <option value="CONFIRMED_PRESENT">Present</option>
                  <option value="CONFIRMED_ABSENT">Absent</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Crossing</label>
                <select
                  value={crossing}
                  onChange={(e) => setCrossing(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs"
                >
                  <option value="">(Keep current)</option>
                  <option value="CONTROLLED">Controlled</option>
                  <option value="MARKED">Marked</option>
                  <option value="NONE_OBSERVED">None</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Median</label>
                <select
                  value={median}
                  onChange={(e) => setMedian(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs"
                >
                  <option value="">(Keep current)</option>
                  <option value="YES">Divided (YES)</option>
                  <option value="NO">Undivided (NO)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-200 mb-1.5">
                Select IRC Engineering Countermeasures
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {treatments.map((t) => (
                  <label
                    key={t.treatmentId}
                    className="flex items-start gap-2 p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs cursor-pointer hover:border-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={selectedTreatmentIds.includes(t.treatmentId)}
                      onChange={() => toggleTreatment(t.treatmentId)}
                      className="mt-0.5 accent-emerald-400"
                    />
                    <div className="flex-1">
                      <div className="font-medium text-slate-100">{t.name}</div>
                      <div className="text-[10px] text-slate-400">
                        {formatINR(t.costRangeINR?.typical)} · VRU -
                        {t.effectivenessRange?.vruRiskReductionPct?.join('–')}%
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                onClick={() => handleEvaluateScenario(true)}
                disabled={runningScen || !selectedSegId}
                className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {runningScen ? 'Simulating...' : 'Run & Save What-If Scenario'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
            {!scenResult ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 py-16">
                Configure counterfactual assumptions on the left and run the simulator to compare
                Baseline vs Scenario safety indicators.
              </div>
            ) : (
              <>
                <div className="rounded-lg bg-amber-950/40 border border-amber-500/40 p-3 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{scenResult.disclaimer}</span>
                </div>

                {scenResult.compatibilityWarnings?.length > 0 && (
                  <div className="rounded-lg bg-red-950/40 border border-red-500/40 p-3 text-xs text-red-200">
                    {scenResult.compatibilityWarnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <DeltaCard
                    label="Priority Score"
                    base={scenResult.baselineResult.safetyPriorityScore}
                    next={scenResult.scenarioResult.safetyPriorityScore}
                    delta={scenResult.deltas.safetyPriorityScoreDelta}
                  />
                  <DeltaCard
                    label="VRU Risk"
                    base={scenResult.baselineResult.vruRisk}
                    next={scenResult.scenarioResult.vruRisk}
                    delta={scenResult.deltas.vruRiskDelta}
                  />
                  <DeltaCard
                    label="Open-Hwy Risk"
                    base={scenResult.baselineResult.openHighwayRisk}
                    next={scenResult.scenarioResult.openHighwayRisk}
                    delta={scenResult.deltas.openHighwayRiskDelta}
                  />
                  <DeltaCard
                    label="Op. Speed (km/h)"
                    base={scenResult.baselineResult.operatingSpeedKmh}
                    next={scenResult.scenarioResult.operatingSpeedKmh}
                    delta={scenResult.deltas.operatingSpeedDeltaKmh}
                  />
                </div>

                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        {
                          metric: 'Priority Score',
                          Baseline: scenResult.baselineResult.safetyPriorityScore ?? 0,
                          Scenario: scenResult.scenarioResult.safetyPriorityScore ?? 0
                        },
                        {
                          metric: 'VRU Risk',
                          Baseline: scenResult.baselineResult.vruRisk,
                          Scenario: scenResult.scenarioResult.vruRisk
                        },
                        {
                          metric: 'Open-Hwy Risk',
                          Baseline: scenResult.baselineResult.openHighwayRisk,
                          Scenario: scenResult.scenarioResult.openHighwayRisk
                        },
                        {
                          metric: 'Collective Harm',
                          Baseline: scenResult.baselineResult.collectiveHarm,
                          Scenario: scenResult.scenarioResult.collectiveHarm
                        }
                      ]}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="metric" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          fontSize: '11px'
                        }}
                      />
                      <Bar dataKey="Baseline" fill="#64748b" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Scenario" fill="#10b981" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="text-xs text-slate-300 flex justify-between border-t border-slate-800 pt-2">
                  <span>
                    Candidate Decision: {scenResult.baselineResult.decisionClass} →{' '}
                    <strong className="text-emerald-300">
                      {scenResult.scenarioResult.decisionClass}
                    </strong>
                  </span>
                  <span>
                    Est. Countermeasure Cost:{' '}
                    <strong>{formatINR(scenResult.scenarioResult.totalEstimatedCostINR)}</strong>
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-wrap items-end gap-4">
            <div className="flex-1 min-w-[240px]">
              <label className="block text-xs text-slate-300 mb-1">
                Corridor Screening Budget Cap (INR):{' '}
                <strong className="text-emerald-300">{formatINR(budgetINR)}</strong>
              </label>
              <input
                type="range"
                min={500000}
                max={25000000}
                step={250000}
                value={budgetINR}
                onChange={(e) => setBudgetINR(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </div>
            <input
              type="number"
              min={0}
              step={100000}
              value={budgetINR}
              onChange={(e) => setBudgetINR(Number(e.target.value))}
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100 w-40"
            />
            <button
              onClick={handleOptimiseBudget}
              disabled={runningBudget || !activeCorridorId}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              {runningBudget ? 'Solving MCKP...' : 'Optimise Allocation (MCKP)'}
            </button>
          </div>

          {budgetResult && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-100">
                  MCKP Optimal vs 3 Baseline Strategies (Relative Benefit Index)
                </h3>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={budgetChartData} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <YAxis
                        type="category"
                        dataKey="strategyName"
                        width={130}
                        tick={{ fill: '#cbd5e1', fontSize: 10 }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          fontSize: '11px'
                        }}
                      />
                      <Bar dataKey="estimatedRelativeBenefit" fill="#10b981" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="text-xs text-slate-300 space-y-1 border-t border-slate-800 pt-2">
                  <div>
                    Allocated: <strong>{formatINR(budgetResult.totalCostINR)}</strong> (Remaining:{' '}
                    {formatINR(budgetResult.remainingBudgetINR)})
                  </div>
                  <div>
                    Estimated Relative Safety Benefit:{' '}
                    <strong className="text-emerald-300">
                      {budgetResult.estimatedRelativeBenefit}
                    </strong>{' '}
                    (range {budgetResult.benefitUncertaintyRange?.join('–')})
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <h3 className="text-xs font-semibold text-slate-100 mb-2">
                  Selected Segment Interventions ({budgetResult.selectedAllocations?.length || 0})
                </h3>
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 pr-2">Segment</th>
                        <th className="py-2 pr-2">Treatment</th>
                        <th className="py-2 pr-2 text-right">Est. Cost</th>
                        <th className="py-2 text-right">Marginal Benefit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {(budgetResult.selectedAllocations || []).map((a, idx) => (
                        <tr key={idx}>
                          <td className="py-2 pr-2 font-mono text-slate-100">{a.segmentCode}</td>
                          <td className="py-2 pr-2 text-slate-300">{a.treatmentName}</td>
                          <td className="py-2 pr-2 text-right font-mono">{formatINR(a.costINR)}</td>
                          <td className="py-2 text-right font-mono text-emerald-300">
                            +{a.marginalRelativeBenefit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DeltaCard({ label, base, next, delta }) {
  return (
    <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="text-xs font-mono text-slate-300 mt-1">
        {base ?? '-'} → <strong className="text-slate-100">{next ?? '-'}</strong>
      </div>
      {delta != null && (
        <div
          className={`text-[11px] font-mono font-semibold mt-0.5 ${
            delta <= 0 ? 'text-emerald-400' : 'text-red-400'
          }`}
        >
          {delta > 0 ? `+${delta}` : delta}
        </div>
      )}
    </div>
  );
}
