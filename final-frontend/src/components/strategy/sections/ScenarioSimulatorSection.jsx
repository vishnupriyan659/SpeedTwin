import React, { useEffect, useMemo } from 'react';
import { RotateCcw, BookmarkPlus, AlertTriangle, Trash2, Lock } from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  SCENARIO_ENUMS,
  ALL_INTERVENTION_CONCEPTS,
  buildSegmentBaselineScenario,
  validateScenarioPayload,
  backendStrategyClient,
} from '../../../adapters/strategyAdapter.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useStrategyStudio } from '../StrategyContext.jsx';
import StrategyRoadScene from '../StrategyRoadScene.jsx';
import {
  RunSimulationButton,
  LocateMapButton,
  HangingDetailTab,
  TreatmentObjectGlyph,
} from '../StrategyControls.jsx';

function CompactInfraSwitch({ label, value, baselineValue, options, onChange }) {
  const modified = value !== baselineValue;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#452637]">{label}</span>
        {modified && (
          <span className="text-[10.5px] font-semibold text-[#B83F59]">Modified</span>
        )}
      </div>
      <div className="flex flex-wrap gap-1 rounded-xl border border-[#E3A7AF]/80 bg-[#FFF9F6] p-1">
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`st-focus-ring flex-1 min-w-[68px] rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#452637] text-[#FFFDFB]'
                  : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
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
  const { locateOnMap, openDetailPanel, detailPanel } = useStrategyStudio();

  const scenario = useAppStore((s) => s.strategy.scenario);
  const selectedSegmentId = useAppStore((s) => s.strategy.selectedSegmentId);

  const initStrategyScenarioForSegment = useAppStore((s) => s.initStrategyScenarioForSegment);
  const updateStrategyScenarioField = useAppStore((s) => s.updateStrategyScenarioField);
  const toggleStrategyScenarioTreatment = useAppStore((s) => s.toggleStrategyScenarioTreatment);
  const saveStrategyScenarioLocalDraft = useAppStore((s) => s.saveStrategyScenarioLocalDraft);
  const deleteStrategyScenarioLocalDraft = useAppStore((s) => s.deleteStrategyScenarioLocalDraft);
  const setStrategyScenarioEvaluationState = useAppStore((s) => s.setStrategyScenarioEvaluationState);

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
          'Automated risk-simulation modelling is currently unavailable. Preview mode never fabricates modelled risk or speed reductions.',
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
      <div className="py-12 text-center text-xs text-[#6E4458]">
        No segments available on the active corridor.
      </div>
    );
  }

  const corridorLocalDrafts = scenario.savedLocalDrafts.filter(
    (d) => d.corridorId === strategyData.corridor.id
  );
  const hasLiveOutput = Boolean(scenario.backendResult && !scenario.resultStale);

  const opModified =
    scenario.modifications.hypotheticalOperatingSpeedKmh !==
    baseline.hypotheticalOperatingSpeedKmh;
  const postedModified = scenario.modifications.postedSpeedKmh !== baseline.postedSpeedKmh;

  const outcomeMetrics = [
    {
      label: 'Operating Speed Δ',
      val: hasLiveOutput ? scenario.backendResult.deltas?.operatingSpeedDeltaKmh : null,
      unit: 'km/h',
      scaleMax: 30,
    },
    {
      label: 'VRU Risk Δ',
      val: hasLiveOutput ? scenario.backendResult.deltas?.vruRiskDelta : null,
      unit: 'pts',
      scaleMax: 40,
    },
    {
      label: 'Open Highway Risk Δ',
      val: hasLiveOutput ? scenario.backendResult.deltas?.openHighwayRiskDelta : null,
      unit: 'pts',
      scaleMax: 40,
    },
    {
      label: 'Personal Risk Δ',
      val: hasLiveOutput ? scenario.backendResult.deltas?.personalRiskDelta : null,
      unit: '',
      scaleMax: 25,
    },
    {
      label: 'Collective Harm Δ',
      val: hasLiveOutput ? scenario.backendResult.deltas?.collectiveHarmDelta : null,
      unit: '',
      scaleMax: 25,
    },
    {
      label: 'Safety Priority Score Δ',
      val: hasLiveOutput ? scenario.backendResult.deltas?.safetyPriorityScoreDelta : null,
      unit: 'pts',
      scaleMax: 40,
    },
  ];

  const openDiffSheet = () => {
    const rows = [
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
        base: baseline.postedSpeedKmh !== null ? `${baseline.postedSpeedKmh} km/h` : 'Unknown',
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
        changed: scenario.modifications.pedestrianSeparation !== baseline.pedestrianSeparation,
      },
      {
        label: 'Crossing facility',
        base: baseline.crossingFacility,
        prop: scenario.modifications.crossingFacility,
        changed: scenario.modifications.crossingFacility !== baseline.crossingFacility,
      },
      {
        label: 'Median availability',
        base: baseline.medianAvailable,
        prop: scenario.modifications.medianAvailable,
        changed: scenario.modifications.medianAvailable !== baseline.medianAvailable,
      },
      {
        label: 'Paved shoulder',
        base: baseline.pavedShoulder,
        prop: scenario.modifications.pavedShoulder,
        changed: scenario.modifications.pavedShoulder !== baseline.pavedShoulder,
      },
    ];

    openDetailPanel({
      id: 'sim-diff',
      wide: true,
      kicker: `Segment ${activeSegment.segmentNumber} Parameter Audit`,
      title: 'Existing Conditions vs Proposed Scenario',
      subtitle: `${changedFieldsCount} hypothetical modification${changedFieldsCount === 1 ? '' : 's'} configured`,
      render: () => (
        <div className="space-y-4">
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[#E3A7AF]/75 text-[11px] text-[#9A687A]">
                <th className="py-2 pr-3 font-semibold">Parameter</th>
                <th className="px-3 py-2 font-semibold">Existing</th>
                <th className="pl-3 py-2 font-semibold text-[#B83F59]">Proposed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3A7AF]/45">
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="py-2 pr-3 font-medium text-[#452637]">{r.label}</td>
                  <td className="px-3 py-2 text-[#6E4458]">{r.base}</td>
                  <td
                    className={`pl-3 py-2 font-semibold ${
                      r.changed ? 'text-[#B83F59]' : 'text-[#6E4458]'
                    }`}
                  >
                    {r.prop}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {scenario.backendResult?.compatibilityWarnings?.length > 0 && (
            <div className="rounded-xl border border-[#E8C47C] bg-[#FFF7E6] p-3 text-xs text-[#92400E] space-y-1">
              <div className="font-semibold text-[#452637]">Backend Compatibility Warnings</div>
              {scenario.backendResult.compatibilityWarnings.map((w, i) => (
                <p key={i}>• {w}</p>
              ))}
            </div>
          )}
        </div>
      ),
    });
  };

  const openSavedDraftsSheet = () => {
    openDetailPanel({
      id: 'sim-saved-drafts',
      kicker: 'Local Session Snapshots',
      title: `Saved Scenario Configurations (${corridorLocalDrafts.length})`,
      subtitle: 'Browser-local scenario presets — never persisted to production records',
      render: () =>
        corridorLocalDrafts.length === 0 ? (
          <p className="text-[#6E4458]">
            No local scenario configurations saved for {strategyData.corridor.code} yet. Adjust
            parameters and click <strong>Save Draft</strong> to store a quick comparison snapshot.
          </p>
        ) : (
          <div className="divide-y divide-[#E3A7AF]/55 tabular-nums">
            {corridorLocalDrafts.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="font-semibold text-[#452637] truncate">
                    {d.name}{' '}
                    <span className="font-normal text-[#9A687A]">(Seg {d.segmentNumber})</span>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#6E4458]">
                    Op {d.modifications.hypotheticalOperatingSpeedKmh ?? '—'} · Posted{' '}
                    {d.modifications.postedSpeedKmh ?? '—'} km/h · Eff{' '}
                    {Number(d.effectivenessPosition).toFixed(2)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteStrategyScenarioLocalDraft(d.id)}
                  aria-label={`Delete draft ${d.name}`}
                  className="rounded-lg border border-[#E3A7AF] p-1.5 text-[#6E4458] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ),
    });
  };

  const openAssumptionsSheet = () => {
    openDetailPanel({
      id: 'sim-assumptions',
      kicker: 'Scientific Discipline',
      title: 'Simulation Scope & Model Limitations',
      subtitle: 'Non-persistent hypothetical evaluation (persistScenario: false)',
      render: () => (
        <div className="space-y-3 text-xs text-[#6E4458]">
          <p>
            <strong className="text-[#452637]">Schematic Visual Preview:</strong> The draggable
            Before / After canvas reflects your configured infrastructure and speed parameters
            schematically. It is not surveyed corridor geometry and does not represent measured
            post-implementation outcomes.
          </p>
          <p>
            <strong className="text-[#452637]">Effectiveness Position (0.00–1.00):</strong> Controls
            where the backend model samples between conservative (0.00), central default (0.50),
            and upper-bound (1.00) treatment effectiveness literature estimates.
          </p>
          <p>
            <strong className="text-[#452637]">Zero Synthetic Fabrication:</strong> When the
            external SpeedTwin evaluation backend is not connected, modelled deltas strictly display{' '}
            <em>Unavailable</em> rather than inventing percentage reductions.
          </p>
        </div>
      ),
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Unboxed Top Studio Control Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3A7AF]/65 pb-4">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <select
            aria-label="Select road segment for scenario simulation"
            value={activeSegment.id}
            onChange={(e) => {
              const seg = strategyData.segments.find((s) => s.id === e.target.value);
              if (seg) initStrategyScenarioForSegment(seg);
            }}
            className="st-focus-ring max-w-[360px] rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] px-3 py-1.5 text-xs font-semibold text-[#452637] cursor-pointer tabular-nums"
          >
            {strategyData.segments.map((s) => (
              <option key={s.id} value={s.id}>
                Seg {s.segmentNumber} · {s.startKm.toFixed(2)}–{s.endKm.toFixed(2)} km ·{' '}
                {s.roadContext} ({DECISION_META[s.decision]?.shortLabel})
              </option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Scenario label"
            value={scenario.name}
            onChange={(e) => updateStrategyScenarioField('name', e.target.value)}
            placeholder="Scenario label"
            className="st-focus-ring w-52 rounded-xl border border-[#E3A7AF]/80 bg-[#FFFDFB] px-3 py-1.5 text-xs text-[#452637] focus:border-[#B83F59] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LocateMapButton
            compact
            label="Locate"
            onClick={() => locateOnMap(activeSegment.id)}
          />
          <button
            type="button"
            onClick={() => initStrategyScenarioForSegment(activeSegment)}
            className="st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] px-3 py-1.5 text-xs font-semibold text-[#6E4458] hover:border-[#B83F59] hover:text-[#452637] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            disabled={!validation.valid}
            onClick={() => saveStrategyScenarioLocalDraft(activeSegment)}
            className="st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] px-3 py-1.5 text-xs font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>Save Draft</span>
          </button>
          <RunSimulationButton
            disabled={!validation.valid}
            busy={scenario.evaluating}
            onClick={handleRunEvaluation}
            label="Run Simulation"
          />
        </div>
      </section>

      {/* 2. Dominant Centerpiece: Interactive Draggable Before vs Proposed Road Experiment */}
      <section className="space-y-2.5">
        <StrategyRoadScene
          mode="simulator"
          segment={activeSegment}
          corridorCode={strategyData.corridor.code}
          baselineScenario={baseline}
          proposedScenario={scenario.modifications}
          selectedTreatmentIds={scenario.selectedTreatmentIds}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E4458]">
          <span>
            Drag the central champagne handle (or use Before / Split / Proposed controls) to inspect
            hypothetical design changes against existing conditions.
          </span>
          <span className="font-mono font-semibold text-[#B83F59] tabular-nums">
            {changedFieldsCount} parameter{changedFieldsCount === 1 ? '' : 's'} modified
          </span>
        </div>
      </section>

      {/* Stale / Error / Validation Alerts */}
      {scenario.resultStale && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#E8C47C] bg-[#FFF7E6] px-4 py-2.5 text-xs text-[#92400E]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>Inputs changed:</strong> Previous simulation output is outdated. Click{' '}
            <strong>Run Simulation</strong> to recalculate.
          </span>
        </div>
      )}

      {!validation.valid && (
        <div className="rounded-xl border border-[#FF4D61]/45 bg-[#FFF0F2] px-4 py-2.5 text-xs text-[#D12E47] space-y-1">
          {validation.errors.map((err, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* 3. Unboxed Two-Zone Workbench: Left Parameter Controls | Right Direct Modelled Scales */}
      <section className="grid grid-cols-1 gap-8 xl:grid-cols-12">
        {/* Left: Direct Parameter Controls */}
        <div className="xl:col-span-7 space-y-5">
          <div>
            <h2 className="font-serif text-base font-semibold text-[#452637]">
              Hypothetical Parameter Controls
            </h2>
            <p className="text-xs text-[#6E4458]">
              Adjust speeds, cross-section facilities, and treatment concepts — baseline field
              assessments remain strictly untouched.
            </p>
          </div>

          {/* Calibrated Speed & Effectiveness Sliders */}
          <div className="space-y-4 border-y border-[#E3A7AF]/60 py-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-semibold text-[#452637]">
                  Hypothetical Operating Speed (15–140 km/h)
                </span>
                <div className="flex items-center gap-2">
                  {opModified && (
                    <span className="text-[10.5px] font-semibold text-[#B83F59]">
                      Baseline {baseline.hypotheticalOperatingSpeedKmh ?? '—'} km/h
                    </span>
                  )}
                  <input
                    type="number"
                    min={15}
                    max={140}
                    value={scenario.modifications.hypotheticalOperatingSpeedKmh ?? ''}
                    onChange={(e) =>
                      updateStrategyScenarioField(
                        'hypotheticalOperatingSpeedKmh',
                        e.target.value === '' ? null : Number(e.target.value)
                      )
                    }
                    placeholder="Blank"
                    aria-label="Hypothetical operating speed value"
                    className="w-18 rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] px-2 py-1 text-right font-mono text-xs font-bold text-[#452637] focus:border-[#B83F59] focus:outline-none"
                  />
                  <span className="text-[11px] text-[#6E4458]">km/h</span>
                </div>
              </div>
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
                className="w-full accent-[#B83F59]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-semibold text-[#452637]">
                  Hypothetical Posted Limit (15–130 km/h)
                </span>
                <div className="flex items-center gap-2">
                  {postedModified && (
                    <span className="text-[10.5px] font-semibold text-[#B83F59]">
                      Baseline {baseline.postedSpeedKmh ?? 'Unknown'}
                    </span>
                  )}
                  <input
                    type="number"
                    min={15}
                    max={130}
                    value={scenario.modifications.postedSpeedKmh ?? ''}
                    onChange={(e) =>
                      updateStrategyScenarioField(
                        'postedSpeedKmh',
                        e.target.value === '' ? null : Number(e.target.value)
                      )
                    }
                    placeholder="Blank"
                    aria-label="Hypothetical posted speed value"
                    className="w-18 rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] px-2 py-1 text-right font-mono text-xs font-bold text-[#452637] focus:border-[#B83F59] focus:outline-none"
                  />
                  <span className="text-[11px] text-[#6E4458]">km/h</span>
                </div>
              </div>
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
                className="w-full accent-[#452637]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-semibold text-[#452637]">
                  Model Effectiveness Position
                </span>
                <span className="font-mono font-bold text-[#B83F59]">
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
                className="w-full accent-[#B83F59]"
              />
              <div className="flex justify-between text-[10.5px] text-[#9A687A]">
                <span>0.00 Conservative</span>
                <span>0.50 Central default</span>
                <span>1.00 Upper bound</span>
              </div>
            </div>
          </div>

          {/* Infrastructure Switches */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CompactInfraSwitch
              label="Pedestrian separation"
              value={scenario.modifications.pedestrianSeparation}
              baselineValue={baseline.pedestrianSeparation}
              options={SCENARIO_ENUMS.pedestrianSeparation}
              onChange={(v) => updateStrategyScenarioField('pedestrianSeparation', v)}
            />
            <CompactInfraSwitch
              label="Crossing facility"
              value={scenario.modifications.crossingFacility}
              baselineValue={baseline.crossingFacility}
              options={SCENARIO_ENUMS.crossingFacility}
              onChange={(v) => updateStrategyScenarioField('crossingFacility', v)}
            />
            <CompactInfraSwitch
              label="Median availability"
              value={scenario.modifications.medianAvailable}
              baselineValue={baseline.medianAvailable}
              options={SCENARIO_ENUMS.medianAvailable}
              onChange={(v) => updateStrategyScenarioField('medianAvailable', v)}
            />
            <CompactInfraSwitch
              label="Paved shoulder"
              value={scenario.modifications.pavedShoulder}
              baselineValue={baseline.pavedShoulder}
              options={SCENARIO_ENUMS.pavedShoulder}
              onChange={(v) => updateStrategyScenarioField('pavedShoulder', v)}
            />
          </div>

          {/* Selectable Treatment Concepts (live visual reflection on Proposed side) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#452637]">
                Bundle Intervention Concepts into Scenario
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#6E4458]">
                {scenario.selectedTreatmentIds.length} active
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {ALL_INTERVENTION_CONCEPTS.slice(0, 12).map((c) => {
                const checked = scenario.selectedTreatmentIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleStrategyScenarioTreatment(c.id)}
                    className={`st-focus-ring flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors cursor-pointer ${
                      checked
                        ? 'border-[#452637] bg-[#452637] text-[#FFFDFB]'
                        : 'border-[#E3A7AF]/75 bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59]'
                    }`}
                  >
                    <TreatmentObjectGlyph conceptId={c.id} categoryId={c.categoryId} size={20} />
                    <span className="truncate">{c.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Direct Horizontal Modelled Comparison Scales (Zero boxed KPI card grid) */}
        <div className="xl:col-span-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2 border-b border-[#E3A7AF]/65 pb-3">
            <div>
              <h2 className="font-serif text-base font-semibold text-[#452637]">
                Modelled Outcome Scales
              </h2>
              <p className="text-xs text-[#6E4458]">
                Hypothetical impact deltas — never observed field proof
              </p>
            </div>
            <span className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#B83F59]">
              {hasLiveOutput ? 'MODELLED ESTIMATE' : 'UNAVAILABLE'}
            </span>
          </div>

          {scenario.error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#E8C47C] bg-[#FFF7E6] p-3 text-xs text-[#92400E]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{scenario.error}</span>
            </div>
          )}

          {/* Direct Precision Scales */}
          <div className="divide-y divide-[#E3A7AF]/50 tabular-nums">
            {outcomeMetrics.map((m) => {
              const hasVal = typeof m.val === 'number' && Number.isFinite(m.val);
              const pct = hasVal ? Math.min(100, (Math.abs(m.val) / m.scaleMax) * 100) : 0;
              const isImprovement = hasVal && m.val < 0;
              return (
                <div key={m.label} className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#452637]">{m.label}</span>
                    <span
                      className={`font-mono font-bold ${
                        hasVal
                          ? isImprovement
                            ? 'text-[#0E7A56]'
                            : 'text-[#B83F59]'
                          : 'text-[#9A687A]'
                      }`}
                    >
                      {hasVal ? `${m.val > 0 ? '+' : ''}${m.val} ${m.unit}`.trim() : 'Unavailable'}
                    </span>
                  </div>
                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#F6E2E4]">
                    {hasVal && (
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, pct)}%`,
                          backgroundColor: isImprovement ? '#0E7A56' : '#B83F59',
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {!hasLiveOutput && (
            <p className="border-t border-[#E3A7AF]/55 pt-3 text-[11.5px] leading-relaxed text-[#6E4458]">
              SpeedTwin never fabricates modelled risk or speed reductions in Preview Mode. Connect
              the backend scenario engine to evaluate these configured hypothetical changes.
            </p>
          )}
        </div>
      </section>

      {/* 4. Bottom Hanging Engineering Detail Rail */}
      <section className="border-t border-[#E3A7AF]/65 pt-0">
        <div className="flex flex-wrap items-start gap-2.5">
          <HangingDetailTab
            label="Baseline vs Proposed Diff"
            value={`${changedFieldsCount} changes`}
            active={detailPanel?.id === 'sim-diff'}
            onClick={openDiffSheet}
          />
          <HangingDetailTab
            label="Saved Local Drafts"
            value={`${corridorLocalDrafts.length}`}
            active={detailPanel?.id === 'sim-saved-drafts'}
            onClick={openSavedDraftsSheet}
          />
          <HangingDetailTab
            label="Model Scope & Assumptions"
            value="Non-persistent"
            active={detailPanel?.id === 'sim-assumptions'}
            onClick={openAssumptionsSheet}
          />
        </div>
      </section>
    </div>
  );
}
