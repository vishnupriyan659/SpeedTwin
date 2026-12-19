import React, { useEffect, useMemo } from 'react';
import {
  Sliders,
  RotateCcw,
  BookmarkPlus,
  Play,
  AlertTriangle,
  Info,
  Trash2,
  MapPin,
  Lock,
} from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  SCENARIO_ENUMS,
  ALL_INTERVENTION_CONCEPTS,
  buildSegmentBaselineScenario,
  validateScenarioPayload,
  backendStrategyClient,
} from '../../../adapters/strategyAdapter.js';
import { useAppStore } from '../../../store/useAppStore.js';

function SegmentedOption({ label, value, options, baselineValue, onChange }) {
  const modified = value !== baselineValue;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[#D6E6EA]">{label}</span>
        {modified && (
          <span className="text-[10px] font-semibold text-[#38BDF8]">Hypothetical change</span>
        )}
      </div>
      <div className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-[#03161D] p-1">
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`st-interactive st-focus-ring flex-1 min-w-[72px] rounded-lg px-2 py-1.5 text-[11px] font-semibold cursor-pointer ${
                active
                  ? 'bg-[#0E3946] text-[#5DF2BC]'
                  : 'text-[#8FA8AE] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function ScenarioSimulatorSection({ strategyData }) {
  const scenario = useAppStore((s) => s.strategy.scenario);
  const selectedSegmentId = useAppStore((s) => s.strategy.selectedSegmentId);

  const initStrategyScenarioForSegment = useAppStore((s) => s.initStrategyScenarioForSegment);
  const updateStrategyScenarioField = useAppStore((s) => s.updateStrategyScenarioField);
  const toggleStrategyScenarioTreatment = useAppStore((s) => s.toggleStrategyScenarioTreatment);
  const saveStrategyScenarioLocalDraft = useAppStore((s) => s.saveStrategyScenarioLocalDraft);
  const deleteStrategyScenarioLocalDraft = useAppStore((s) => s.deleteStrategyScenarioLocalDraft);
  const setStrategyScenarioEvaluationState = useAppStore((s) => s.setStrategyScenarioEvaluationState);
  const focusStrategyMapSegment = useAppStore((s) => s.focusStrategyMapSegment);

  // Pick active scenario segment cleanly (defaults to selected planner segment or top priority)
  const activeSegment = useMemo(() => {
    const targetId = scenario.segmentId || selectedSegmentId;
    return (
      strategyData.segments.find((s) => s.id === targetId) ||
      strategyData.prioritySegments[0] ||
      strategyData.segments[0] ||
      null
    );
  }, [strategyData.segments, strategyData.prioritySegments, scenario.segmentId, selectedSegmentId]);

  useEffect(() => {
    if (activeSegment && scenario.segmentId !== activeSegment.id) {
      initStrategyScenarioForSegment(activeSegment);
    }
  }, [activeSegment, scenario.segmentId, initStrategyScenarioForSegment]);

  const baseline = useMemo(() => buildSegmentBaselineScenario(activeSegment), [activeSegment]);

  const validation = useMemo(
    () =>
      validateScenarioPayload({
        modifications: scenario.modifications,
        effectivenessPosition: scenario.effectivenessPosition,
      }),
    [scenario.modifications, scenario.effectivenessPosition]
  );

  const changedFieldsCount = useMemo(() => {
    let count = 0;
    const m = scenario.modifications;
    if (m.hypotheticalOperatingSpeedKmh !== baseline.hypotheticalOperatingSpeedKmh) count += 1;
    if (m.postedSpeedKmh !== baseline.postedSpeedKmh) count += 1;
    if (m.pedestrianSeparation !== baseline.pedestrianSeparation) count += 1;
    if (m.crossingFacility !== baseline.crossingFacility) count += 1;
    if (m.medianAvailable !== baseline.medianAvailable) count += 1;
    if (m.pavedShoulder !== baseline.pavedShoulder) count += 1;
    if ((scenario.selectedTreatmentIds || []).length > 0) count += 1;
    return count;
  }, [scenario.modifications, baseline, scenario.selectedTreatmentIds]);

  const handleRunEvaluation = async () => {
    if (!activeSegment || !validation.valid) return;
    if (!strategyData.backendConfigured) {
      setStrategyScenarioEvaluationState({
        evaluating: false,
        error:
          'Automated risk-simulation modelling is currently unavailable. Demonstration mode never fabricates modelled risk reductions.',
      });
      return;
    }

    setStrategyScenarioEvaluationState({ evaluating: true, error: null });
    const res = await backendStrategyClient.evaluateScenario({
      segmentId: activeSegment.id,
      name: scenario.name,
      modifications: scenario.modifications,
      selectedTreatmentIds: scenario.selectedTreatmentIds,
      effectivenessPosition: scenario.effectivenessPosition,
    });

    if (!res.ok) {
      setStrategyScenarioEvaluationState({
        evaluating: false,
        error: res.error,
      });
      return;
    }
    setStrategyScenarioEvaluationState({
      evaluating: false,
      backendResult: res.data,
      resultStale: false,
      error: null,
    });
  };

  if (!activeSegment) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#05202A] p-6 text-xs text-[#9BB3B9]">
        No segments available on the active corridor.
      </div>
    );
  }

  const meta = DECISION_META[activeSegment.decision] || DECISION_META.CANNOT_ASSESS;
  const corridorLocalDrafts = scenario.savedLocalDrafts.filter(
    (d) => d.corridorId === strategyData.corridor.id
  );

  const opModified =
    scenario.modifications.hypotheticalOperatingSpeedKmh !==
    baseline.hypotheticalOperatingSpeedKmh;
  const postedModified = scenario.modifications.postedSpeedKmh !== baseline.postedSpeedKmh;

  return (
    <div className="space-y-5">
      {/* Segment Selector & Read-Only Baseline Strip */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#5DF2BC]">
              <Sliders className="h-4 w-4" />
              <span>What-If Engineering Lab</span>
            </div>
            <select
              aria-label="Select road segment for scenario simulation"
              value={activeSegment.id}
              onChange={(e) => {
                const seg = strategyData.segments.find((s) => s.id === e.target.value);
                if (seg) initStrategyScenarioForSegment(seg);
              }}
              className="st-focus-ring rounded-xl border border-white/14 bg-[#03161D] px-3 py-1.5 text-xs font-semibold text-[#F5FAFA] cursor-pointer tabular-nums"
            >
              {strategyData.segments.map((s) => (
                <option key={s.id} value={s.id}>
                  Seg {s.segmentNumber} · {s.startKm.toFixed(2)}–{s.endKm.toFixed(2)} km ·{' '}
                  {s.roadContext} ({DECISION_META[s.decision]?.shortLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => focusStrategyMapSegment(activeSegment.id, 'planner')}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-[#E2EEF0] hover:border-[#5DF2BC]/45 hover:text-[#5DF2BC] cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>View on Map</span>
            </button>
            <button
              type="button"
              onClick={() => initStrategyScenarioForSegment(activeSegment)}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-[#CFE0E4] hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset to Baseline</span>
            </button>
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => saveStrategyScenarioLocalDraft(activeSegment)}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[#7DD3FC] hover:bg-[#38BDF8]/20 disabled:opacity-40 cursor-pointer"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              <span>Save Local Draft</span>
            </button>
          </div>
        </div>

        {/* Baseline Assessment Summary */}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 sm:grid-cols-4 lg:grid-cols-7 tabular-nums text-xs">
          <div className="bg-[#03161D] px-3 py-2.5">
            <div className="text-[10px] text-[#8FA8AE]">Segment</div>
            <div className="mt-0.5 font-display font-bold text-[#F5FAFA]">
              Seg {activeSegment.segmentNumber}
            </div>
            <div className="text-[10px] text-[#7D989F]">
              {activeSegment.startKm.toFixed(2)}–{activeSegment.endKm.toFixed(2)} km
            </div>
          </div>
          <div className="bg-[#03161D] px-3 py-2.5">
            <div className="text-[10px] text-[#8FA8AE]">Decision</div>
            <div className="mt-0.5 font-display font-bold" style={{ color: meta.color }}>
              {meta.label}
            </div>
            <div className="truncate text-[10px] text-[#7D989F]">{activeSegment.roadContext}</div>
          </div>
          <div className="bg-[#03161D] px-3 py-2.5">
            <div className="text-[10px] text-[#8FA8AE]">Operating Speed</div>
            <div className="mt-0.5 font-display font-bold text-[#38BDF8]">
              {activeSegment.operatingSpeedKmh !== null
                ? `${activeSegment.operatingSpeedKmh} km/h`
                : 'Unavailable'}
            </div>
          </div>
          <div className="bg-[#03161D] px-3 py-2.5">
            <div className="text-[10px] text-[#8FA8AE]">Prelim. Benchmark</div>
            <div className="mt-0.5 font-display font-bold text-[#35E5AA]">
              {activeSegment.preliminaryBenchmarkKmh !== null
                ? `${activeSegment.preliminaryBenchmarkKmh} km/h`
                : 'Unavailable'}
            </div>
          </div>
          <div className="bg-[#03161D] px-3 py-2.5">
            <div className="text-[10px] text-[#8FA8AE]">Posted Limit</div>
            <div className="mt-0.5 font-display font-bold text-[#E2EEF0]">
              {activeSegment.recordedPostedLimitKmh !== null
                ? `${activeSegment.recordedPostedLimitKmh} km/h`
                : 'Unknown'}
            </div>
          </div>
          <div className="bg-[#03161D] px-3 py-2.5">
            <div className="text-[10px] text-[#8FA8AE]">Risk / VRU / Hwy</div>
            <div className="mt-0.5 font-display font-bold text-[#F5FAFA]">
              {activeSegment.priorityScore ?? '—'} / {activeSegment.vruRisk ?? '—'} /{' '}
              {activeSegment.openHighwayRisk ?? '—'}
            </div>
          </div>
          <div className="bg-[#03161D] px-3 py-2.5">
            <div className="text-[10px] text-[#8FA8AE]">Evidence Base</div>
            <div className="mt-0.5 font-display font-bold text-[#5DF2BC]">
              {activeSegment.evidenceCompletenessPct}%
            </div>
          </div>
        </div>
      </section>

      {/* Main Two-Column Lab: Left Hypothetical Controls | Right Existing vs Proposed Comparison */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Hypothetical Controls */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-4 xl:col-span-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/8 pb-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                Hypothetical Parameter Controls
              </h3>
              <p className="text-[11px] text-[#8FA8AE]">
                All modifications below are hypothetical inputs—existing assessments remain untouched
              </p>
            </div>
            <span className="text-[11px] font-semibold text-[#38BDF8] tabular-nums">
              {changedFieldsCount} modified
            </span>
          </div>

          {/* Scenario Name */}
          <div>
            <label className="block text-xs font-medium text-[#D6E6EA]">Scenario label</label>
            <input
              type="text"
              value={scenario.name}
              onChange={(e) => updateStrategyScenarioField('name', e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/12 bg-[#03161D] px-3 py-2 text-xs text-[#F5FAFA] focus:border-[#5DF2BC] focus:outline-none"
            />
          </div>

          {/* Operating Speed (15-140 km/h or null) */}
          <div className="space-y-1.5 rounded-xl border border-white/8 bg-[#03161D]/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#D6E6EA]">
                Hypothetical operating speed (15–140 km/h)
              </span>
              {opModified && (
                <span className="text-[10px] font-semibold text-[#38BDF8]">Hypothetical</span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={15}
                max={140}
                step={1}
                value={scenario.modifications.hypotheticalOperatingSpeedKmh ?? 60}
                onChange={(e) =>
                  updateStrategyScenarioField(
                    'hypotheticalOperatingSpeedKmh',
                    Number(e.target.value)
                  )
                }
                aria-label="Hypothetical operating speed slider"
                className="flex-1 accent-[#38BDF8]"
              />
              <input
                type="number"
                min={15}
                max={140}
                value={scenario.modifications.hypotheticalOperatingSpeedKmh ?? ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  updateStrategyScenarioField(
                    'hypotheticalOperatingSpeedKmh',
                    raw === '' ? null : Number(raw)
                  );
                }}
                placeholder="Blank"
                className="w-20 rounded-lg border border-white/14 bg-[#05202A] px-2 py-1 text-right text-xs font-bold text-[#38BDF8] tabular-nums focus:border-[#5DF2BC] focus:outline-none"
              />
              <span className="text-[11px] text-[#8FA8AE]">km/h</span>
            </div>
          </div>

          {/* Hypothetical Posted Speed Limit (15-130 km/h or null) */}
          <div className="space-y-1.5 rounded-xl border border-white/8 bg-[#03161D]/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#D6E6EA]">
                Hypothetical posted speed limit (15–130 km/h)
              </span>
              {postedModified && (
                <span className="text-[10px] font-semibold text-[#38BDF8]">Hypothetical</span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={15}
                max={130}
                step={5}
                value={scenario.modifications.postedSpeedKmh ?? 50}
                onChange={(e) =>
                  updateStrategyScenarioField('postedSpeedKmh', Number(e.target.value))
                }
                aria-label="Hypothetical posted speed slider"
                className="flex-1 accent-[#5DF2BC]"
              />
              <input
                type="number"
                min={15}
                max={130}
                value={scenario.modifications.postedSpeedKmh ?? ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  updateStrategyScenarioField('postedSpeedKmh', raw === '' ? null : Number(raw));
                }}
                placeholder="Blank"
                className="w-20 rounded-lg border border-white/14 bg-[#05202A] px-2 py-1 text-right text-xs font-bold text-[#5DF2BC] tabular-nums focus:border-[#5DF2BC] focus:outline-none"
              />
              <span className="text-[11px] text-[#8FA8AE]">km/h</span>
            </div>
          </div>

          {/* Infrastructure Segmented Controls */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SegmentedOption
              label="Pedestrian separation"
              value={scenario.modifications.pedestrianSeparation}
              baselineValue={baseline.pedestrianSeparation}
              options={SCENARIO_ENUMS.pedestrianSeparation}
              onChange={(v) => updateStrategyScenarioField('pedestrianSeparation', v)}
            />
            <SegmentedOption
              label="Crossing facility"
              value={scenario.modifications.crossingFacility}
              baselineValue={baseline.crossingFacility}
              options={SCENARIO_ENUMS.crossingFacility}
              onChange={(v) => updateStrategyScenarioField('crossingFacility', v)}
            />
            <SegmentedOption
              label="Median availability"
              value={scenario.modifications.medianAvailable}
              baselineValue={baseline.medianAvailable}
              options={SCENARIO_ENUMS.medianAvailable}
              onChange={(v) => updateStrategyScenarioField('medianAvailable', v)}
            />
            <SegmentedOption
              label="Paved shoulder"
              value={scenario.modifications.pavedShoulder}
              baselineValue={baseline.pavedShoulder}
              options={SCENARIO_ENUMS.pavedShoulder}
              onChange={(v) => updateStrategyScenarioField('pavedShoulder', v)}
            />
          </div>

          {/* Effectiveness Assumption Slider (0 to 1, default 0.5) */}
          <div className="space-y-1.5 rounded-xl border border-white/8 bg-[#03161D]/70 p-3">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-medium text-[#D6E6EA]">
                Effectiveness assumption (model parameter)
              </span>
              <span className="font-display font-bold text-[#5DF2BC]">
                {Number(scenario.effectivenessPosition).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={scenario.effectivenessPosition}
              onChange={(e) =>
                updateStrategyScenarioField('effectivenessPosition', Number(e.target.value))
              }
              aria-label="Effectiveness assumption between 0 and 1"
              className="w-full accent-[#5DF2BC]"
            />
            <div className="flex justify-between text-[10px] text-[#8FA8AE]">
              <span>0.00 Conservative bound</span>
              <span>0.50 Central default</span>
              <span>1.00 Upper bound</span>
            </div>
          </div>

          {/* Treatment / Concept Selection */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#D6E6EA]">
                Selected intervention concepts (preliminary screening catalogue)
              </span>
              <span className="text-[10.5px] text-[#8FA8AE] tabular-nums">
                {scenario.selectedTreatmentIds.length} selected
              </span>
            </div>
            <div className="max-h-36 overflow-y-auto st-scroll grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-xl border border-white/8 bg-[#03161D]/65 p-2">
              {ALL_INTERVENTION_CONCEPTS.slice(0, 12).map((c) => {
                const checked = scenario.selectedTreatmentIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleStrategyScenarioTreatment(c.id)}
                    className={`st-interactive flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] cursor-pointer ${
                      checked
                        ? 'border-[#5DF2BC]/55 bg-[#5DF2BC]/12 text-[#F5FAFA]'
                        : 'border-white/6 text-[#9BB3B9] hover:border-white/18 hover:text-white'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: c.categoryColor }}
                    />
                    <span className="truncate">{c.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Validation Errors */}
          {!validation.valid && (
            <div className="rounded-xl border border-[#FF4D61]/40 bg-[#FF4D61]/12 p-3 text-xs text-[#FFB3BC] space-y-1">
              {validation.errors.map((err, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{err}</span>
                </div>
              ))}
            </div>
          )}

          {/* Explicit Run Evaluation Action */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
            <div className="text-[11px] text-[#8FA8AE]">
              Evaluations run as non-persistent hypothetical checks.
            </div>
            <button
              type="button"
              disabled={!validation.valid || scenario.evaluating}
              onClick={handleRunEvaluation}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#5DF2BC]/45 bg-[#5DF2BC]/14 px-4 py-2 font-display text-xs font-bold text-[#5DF2BC] hover:bg-[#5DF2BC]/22 disabled:opacity-40 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>
                {scenario.evaluating ? 'Evaluating…' : 'Run Scenario Evaluation'}
              </span>
            </button>
          </div>
        </div>

        {/* Right: Existing Conditions vs Proposed Scenario Comparison + Evaluation Results */}
        <div className="space-y-4 xl:col-span-6">
          {/* Stale Result Warning Banner */}
          {scenario.resultStale && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#FFB547]/40 bg-[#FFB547]/12 px-4 py-3 text-xs text-[#FFE0A6]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
              <div>
                <strong>Scenario inputs changed:</strong> Previous evaluation results are now
                outdated. Re-run evaluation to compute updated deltas.
              </div>
            </div>
          )}

          {/* Side-by-Side Comparison Table */}
          <div className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-4">
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Existing Conditions vs Proposed Scenario
            </h3>
            <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
              Direct parameter comparison for Segment {activeSegment.segmentNumber}
            </p>

            <div className="mt-3 overflow-x-auto st-scroll">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] text-[#8FA8AE]">
                    <th className="py-2 pr-3 font-semibold">Parameter</th>
                    <th className="px-3 py-2 font-semibold">Existing Conditions</th>
                    <th className="pl-3 py-2 font-semibold text-[#38BDF8]">
                      Proposed Scenario (Hypothetical)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {[
                    {
                      label: 'Operating speed',
                      base:
                        baseline.hypotheticalOperatingSpeedKmh !== null
                          ? `${baseline.hypotheticalOperatingSpeedKmh} km/h`
                          : 'Unavailable',
                      prop:
                        scenario.modifications.hypotheticalOperatingSpeedKmh !== null
                          ? `${scenario.modifications.hypotheticalOperatingSpeedKmh} km/h`
                          : 'Unspecified',
                      changed: opModified,
                    },
                    {
                      label: 'Posted speed limit',
                      base:
                        baseline.postedSpeedKmh !== null
                          ? `${baseline.postedSpeedKmh} km/h`
                          : 'Unknown',
                      prop:
                        scenario.modifications.postedSpeedKmh !== null
                          ? `${scenario.modifications.postedSpeedKmh} km/h`
                          : 'Unknown',
                      changed: postedModified,
                    },
                    {
                      label: 'Pedestrian separation',
                      base: baseline.pedestrianSeparation,
                      prop: scenario.modifications.pedestrianSeparation,
                      changed:
                        scenario.modifications.pedestrianSeparation !==
                        baseline.pedestrianSeparation,
                    },
                    {
                      label: 'Crossing facility',
                      base: baseline.crossingFacility,
                      prop: scenario.modifications.crossingFacility,
                      changed:
                        scenario.modifications.crossingFacility !== baseline.crossingFacility,
                    },
                    {
                      label: 'Median availability',
                      base: baseline.medianAvailable,
                      prop: scenario.modifications.medianAvailable,
                      changed:
                        scenario.modifications.medianAvailable !== baseline.medianAvailable,
                    },
                    {
                      label: 'Paved shoulder',
                      base: baseline.pavedShoulder,
                      prop: scenario.modifications.pavedShoulder,
                      changed: scenario.modifications.pavedShoulder !== baseline.pavedShoulder,
                    },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-2 pr-3 text-[#B7CCD1]">{row.label}</td>
                      <td className="px-3 py-2 text-[#9BB3B9]">{row.base}</td>
                      <td
                        className={`pl-3 py-2 font-semibold ${
                          row.changed ? 'text-[#38BDF8]' : 'text-[#9BB3B9]'
                        }`}
                      >
                        {row.prop}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Modelled Evaluation Output Panel */}
          <div className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                  Engineering Evaluation Output
                </h3>
                <p className="text-[11px] text-[#8FA8AE]">
                  Hypothetical scenario impact assessment (not observed field data)
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[#FFB547]">
                {scenario.backendResult && !scenario.resultStale
                  ? 'Modelled Estimate'
                  : 'Service Unavailable'}
              </span>
            </div>

            {scenario.error && (
              <div className="flex items-start gap-2 rounded-xl border border-[#FFB547]/35 bg-[#FFB547]/10 p-3 text-xs text-[#FFE0A6]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
                <span>{scenario.error}</span>
              </div>
            )}

            {scenario.backendResult && !scenario.resultStale ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 tabular-nums">
                  {[
                    {
                      label: 'Operating Speed Delta',
                      val: scenario.backendResult.deltas?.operatingSpeedDeltaKmh,
                      unit: 'km/h',
                    },
                    {
                      label: 'VRU Risk Delta',
                      val: scenario.backendResult.deltas?.vruRiskDelta,
                      unit: 'pts',
                    },
                    {
                      label: 'Open Highway Risk Delta',
                      val: scenario.backendResult.deltas?.openHighwayRiskDelta,
                      unit: 'pts',
                    },
                    {
                      label: 'Personal Risk Delta',
                      val: scenario.backendResult.deltas?.personalRiskDelta,
                      unit: '',
                    },
                    {
                      label: 'Collective Harm Delta',
                      val: scenario.backendResult.deltas?.collectiveHarmDelta,
                      unit: '',
                    },
                    {
                      label: 'Priority Score Delta',
                      val: scenario.backendResult.deltas?.safetyPriorityScoreDelta,
                      unit: 'pts',
                    },
                  ].map((d) => (
                    <div
                      key={d.label}
                      className="rounded-xl border border-white/8 bg-[#03161D]/75 p-2.5"
                    >
                      <div className="text-[10px] text-[#8FA8AE]">{d.label}</div>
                      <div className="mt-0.5 font-display text-sm font-bold text-[#5DF2BC]">
                        {typeof d.val === 'number'
                          ? `${d.val > 0 ? '+' : ''}${d.val} ${d.unit}`.trim()
                          : 'Unavailable'}
                      </div>
                    </div>
                  ))}
                </div>
                {scenario.backendResult.compatibilityWarnings?.length > 0 && (
                  <div className="rounded-xl border border-[#FFB547]/30 bg-[#FFB547]/10 p-3 text-xs text-[#FFE0A6] space-y-1">
                    <div className="font-semibold">Treatment Compatibility Warnings</div>
                    {scenario.backendResult.compatibilityWarnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs tabular-nums">
                  {[
                    'Operating Speed Δ',
                    'VRU Risk Δ',
                    'Open Highway Risk Δ',
                    'Personal Risk Δ',
                    'Collective Harm Δ',
                    'Safety Priority Score Δ',
                  ].map((metric) => (
                    <div
                      key={metric}
                      className="rounded-xl border border-white/8 bg-[#03161D]/65 p-2.5"
                    >
                      <div className="text-[10px] text-[#8FA8AE]">{metric}</div>
                      <div className="mt-0.5 font-display text-xs font-bold text-[#7D989F]">
                        Unavailable
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-start gap-2 rounded-xl border border-white/8 bg-[#03161D]/70 p-3 text-[11px] leading-relaxed text-[#9BB3B9]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5DF2BC]" />
                  <span>
                    SpeedTwin never estimates arbitrary percentage reductions or presents modelled
                    scenarios as observed outcomes. Automated risk-simulation modelling is currently
                    unavailable in demonstration mode.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Local Saved Scenario Drafts Comparison */}
          {corridorLocalDrafts.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <h3 className="font-display font-bold text-[#F5FAFA]">
                  Saved Local Configuration Drafts ({corridorLocalDrafts.length})
                </h3>
                <span className="text-[10.5px] text-[#8FA8AE]">Local browser session only</span>
              </div>
              <div className="space-y-2">
                {corridorLocalDrafts.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#03161D]/75 px-3 py-2 text-xs tabular-nums"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#F5FAFA] truncate">
                        {d.name} <span className="text-[#8FA8AE]">(Seg {d.segmentNumber})</span>
                      </div>
                      <div className="text-[10.5px] text-[#9BB3B9]">
                        Op: {d.modifications.hypotheticalOperatingSpeedKmh ?? '—'} km/h · Posted:{' '}
                        {d.modifications.postedSpeedKmh ?? '—'} km/h · Eff:{' '}
                        {Number(d.effectivenessPosition).toFixed(2)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteStrategyScenarioLocalDraft(d.id)}
                      aria-label={`Delete draft ${d.name}`}
                      className="text-[#8FA8AE] hover:text-[#FF8C97] cursor-pointer p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
