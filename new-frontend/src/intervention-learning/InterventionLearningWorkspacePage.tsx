import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Download,
  FlaskConical,
  GitBranch,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  GovernanceActorContext,
  fetchCorridorsList,
  fetchCorridorSegments,
  fetchPhase6Library,
  fetchPhase6Interventions,
  createPhase6Intervention,
  freezePhase6Baseline,
  appendPhase6Monitoring,
  fetchPhase6ControlMatch,
  evaluatePhase6Intervention,
  transitionPhase6Lifecycle,
  fetchPhase6Recommendations,
  comparePhase6Budget,
  simulatePhase6Scenario,
  fetchPhase6Models,
  createPhase6CandidateModel,
  shadowEvaluatePhase6Model,
  promotePhase6Model,
  rollbackPhase6Model,
  fetchPhase6Drift,
  fetchPhase6InspectionPriorities,
  fetchPhase6HackathonDemo,
  fetchPhase6Experiments,
  exportPhase6Report,
} from './digitalTwinClient';

type ActiveTab = 'LIFECYCLE' | 'DEMO' | 'BUDGET_LIBRARY' | 'GOVERNANCE' | 'EXPERIMENTS';

const ACTOR_PRESETS: Array<{ id: string; label: string; ctx: GovernanceActorContext }> = [
  {
    id: 'eng_creator',
    label: 'Engineer A — Proposal Creator (engineer)',
    ctx: { actorName: 'Engineer A (NH-332 Corridor)', role: 'engineer' },
  },
  {
    id: 'rev_auditor',
    label: 'Reviewer B — Independent Safety Auditor (admin)',
    ctx: { actorName: 'Reviewer B (Independent Safety Audit)', role: 'admin' },
  },
  {
    id: 'readonly_viewer',
    label: 'Public Read-Only Viewer (viewer — write blocked)',
    ctx: { actorName: 'Read-Only Citizen Viewer', role: 'viewer' },
  },
];

export default function InterventionLearningWorkspacePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('LIFECYCLE');
  const [actorPresetId, setActorPresetId] = useState<string>(ACTOR_PRESETS[0].id);
  const currentActor = ACTOR_PRESETS.find((p) => p.id === actorPresetId)?.ctx || ACTOR_PRESETS[0].ctx;

  // Core data state
  const [corridors, setCorridors] = useState<any[]>([]);
  const [selectedCorridorId, setSelectedCorridorId] = useState<string>('');
  const [segments, setSegments] = useState<any[]>([]);
  const [selectedSegmentCode, setSelectedSegmentCode] = useState<string>('');
  const [recommendationsData, setRecommendationsData] = useState<any>(null);
  const [libraryData, setLibraryData] = useState<any>(null);
  const [interventionsState, setInterventionsState] = useState<any>(null);
  const [selectedCase, setSelectedCase] = useState<any>(null);
  const [controlMatchData, setControlMatchData] = useState<any>(null);

  // Proposal form
  const [proposalTypeId, setProposalTypeId] = useState<string>('P6_SPD_VILLAGE_GATEWAY');
  const [proposalProblem, setProposalProblem] = useState<string>(
    'High approach operating speeds entering rural settlement frontage without perceptual gateway.'
  );

  // Budget & What-If state
  const [budgetAmount, setBudgetAmount] = useState<number>(500000);
  const [budgetResult, setBudgetResult] = useState<any>(null);
  const [whatIfIds, setWhatIfIds] = useState<string[]>(['P6_SPD_VILLAGE_GATEWAY', 'P6_SGN_MISSING_SIGN_INSTALL']);
  const [whatIfResult, setWhatIfResult] = useState<any>(null);
  const [libraryDomainFilter, setLibraryDomainFilter] = useState<string>('ALL');

  // Demo, Governance & Experiments state
  const [demoData, setDemoData] = useState<any>(null);
  const [modelsData, setModelsData] = useState<any>(null);
  const [driftData, setDriftData] = useState<any>(null);
  const [inspectionData, setInspectionData] = useState<any>(null);
  const [experimentsData, setExperimentsData] = useState<any>(null);

  // Feedback banners
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadWorkspaceOverview = useCallback(async () => {
    try {
      setErrorMessage(null);
      const [cors, lib, intv, mdls, drf] = await Promise.all([
        fetchCorridorsList(),
        fetchPhase6Library(),
        fetchPhase6Interventions(false),
        fetchPhase6Models(true),
        fetchPhase6Drift(),
      ]);
      setCorridors(cors);
      setLibraryData(lib);
      setInterventionsState(intv);
      setModelsData(mdls);
      setDriftData(drf);
      if (intv?.interventions?.length > 0 && !selectedCase) {
        setSelectedCase(intv.interventions[0]);
      }
      if (cors.length > 0 && !selectedCorridorId) {
        setSelectedCorridorId(cors[0]._id || cors[0].id);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to connect to Phase 6 Digital Twin backend.');
    }
  }, [selectedCase, selectedCorridorId]);

  useEffect(() => {
    loadWorkspaceOverview();
  }, [loadWorkspaceOverview]);

  useEffect(() => {
    if (!selectedCorridorId) return;
    let active = true;
    (async () => {
      try {
        const [segs, insp] = await Promise.all([
          fetchCorridorSegments(selectedCorridorId),
          fetchPhase6InspectionPriorities(selectedCorridorId),
        ]);
        if (!active) return;
        setSegments(segs);
        setInspectionData(insp);
        if (segs.length > 0) {
          setSelectedSegmentCode((prev) =>
            segs.some((s: any) => s.segmentCode === prev) ? prev : segs[0].segmentCode
          );
        }
      } catch {
        // Ignore transient corridor fetch error
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedCorridorId]);

  useEffect(() => {
    if (!selectedSegmentCode) return;
    let active = true;
    (async () => {
      try {
        const rec = await fetchPhase6Recommendations(selectedSegmentCode);
        if (active) setRecommendationsData(rec);
      } catch {
        // Keep previous recommendation state
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedSegmentCode, modelsData?.activeProductionVersion]);

  const refreshInterventionsAndSelect = async (targetInterventionId?: string) => {
    const intv = await fetchPhase6Interventions(false);
    setInterventionsState(intv);
    const list = intv?.interventions || [];
    if (targetInterventionId) {
      const match = list.find((c: any) => c.interventionId === targetInterventionId);
      if (match) setSelectedCase(match);
    } else if (selectedCase) {
      const match = list.find((c: any) => c.interventionId === selectedCase.interventionId);
      if (match) setSelectedCase(match);
    }
  };

  const handleCreateProposal = async () => {
    try {
      setErrorMessage(null);
      setBusyMessage('Creating Phase 6 intervention proposal...');
      const created = await createPhase6Intervention(
        {
          corridorId: selectedCorridorId || null,
          segmentCode: selectedSegmentCode || 'NH332K-S001',
          interventionTypeId: proposalTypeId,
          identifiedProblem: proposalProblem,
          isSimulatedDemo: false,
        },
        currentActor
      );
      await refreshInterventionsAndSelect(created.interventionId);
      setSelectedCase(created);
      setSuccessMessage(`Created intervention proposal ${created.interventionId} (${created.status}).`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Proposal creation failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleTransition = async (targetStatus: string) => {
    if (!selectedCase) return;
    try {
      setErrorMessage(null);
      setBusyMessage(`Transitioning ${selectedCase.interventionId} -> ${targetStatus}...`);
      const updated = await transitionPhase6Lifecycle(
        selectedCase.interventionId,
        {
          targetStatus,
          notes: `Transitioned to ${targetStatus} via Phase 6 Research Workspace`,
        },
        currentActor
      );
      setSelectedCase(updated);
      await refreshInterventionsAndSelect(updated.interventionId);
      setSuccessMessage(`Transitioned ${updated.interventionId} to ${updated.status}.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Lifecycle transition rejected.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleFreezeBaseline = async () => {
    if (!selectedCase) return;
    try {
      setErrorMessage(null);
      setBusyMessage('Freezing immutable SHA-256 pre-intervention baseline...');
      const isCorrection = (selectedCase.baselineVersions?.length || 0) > 0;
      const res = await freezePhase6Baseline(
        selectedCase.interventionId,
        {
          independentSampleCount: 32,
          correctionReason: isCorrection ? 'Appended updated baseline sample batch with audit trail' : undefined,
          metrics: {
            rawSpeedSamplesKmh: [63, 65, 61, 66, 64, 62, 67, 60, 64, 65, 63, 66],
            verifiedSpeedCompliancePct: 42,
          },
        },
        currentActor
      );
      await refreshInterventionsAndSelect(selectedCase.interventionId);
      setSuccessMessage(
        `Frozen baseline v${res.activeBaselineVersion} (SHA-256: ${String(res.baseline?.integrityChecksum || '').slice(0, 16)}...).`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Baseline freeze failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRecordMonitoringAndEvaluate = async () => {
    if (!selectedCase) return;
    try {
      setErrorMessage(null);
      setBusyMessage('Recording post-intervention observations & running counterfactual evaluation...');
      await appendPhase6Monitoring(
        selectedCase.interventionId,
        {
          observationPeriodDays: 35,
          independentSampleCount: 34,
          rawSpeedSamplesKmh: [55, 56, 54, 57, 53, 56, 55, 58, 54, 55, 56, 54],
          verifiedSpeedCompliancePct: 71,
          comparabilityContext: {
            weatherMatch: 'MATCHED',
            seasonMatch: 'MATCHED',
            nearbyRoadworks: false,
          },
        },
        currentActor
      );
      const ctrl = await fetchPhase6ControlMatch(selectedCase.interventionId);
      setControlMatchData(ctrl.controlMatch);

      const ev = await evaluatePhase6Intervention(
        selectedCase.interventionId,
        {
          metricKey: 'meanOperatingSpeedKmh',
          controlPreSamples: [63, 64, 62, 65, 63, 64, 62, 63, 65, 64],
          controlPostSamples: [62.5, 63.5, 62, 64, 63, 63.5, 62, 63, 64, 63],
        },
        currentActor
      );
      await refreshInterventionsAndSelect(selectedCase.interventionId);
      setSuccessMessage(
        `Evaluated via ${ev.evaluationResult.selectedMethod}: effect=${ev.evaluationResult.primaryEffectEstimate} km/h; eligibility=${ev.learningEligibility.status}.`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Evaluation failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleLoadHackathonDemo = async () => {
    try {
      setErrorMessage(null);
      setBusyMessage('Executing live 3-Scenario Hackathon Demonstration (Scenarios A, B, C)...');
      const demo = await fetchPhase6HackathonDemo();
      setDemoData(demo);
      setSuccessMessage('Computed Scenarios A (Beneficial), B (Inconclusive), and C (Adverse) in isolated shadow mode.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Hackathon demo execution failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleCompareBudget = async (amountINR = budgetAmount) => {
    try {
      setErrorMessage(null);
      setBudgetAmount(amountINR);
      setBusyMessage(`Comparing 5 budget allocation strategies at ₹${amountINR.toLocaleString('en-IN')}...`);
      const res = await comparePhase6Budget({
        corridorId: selectedCorridorId || undefined,
        budgetINR: amountINR,
      });
      setBudgetResult(res);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Budget comparison failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSimulateWhatIf = async () => {
    try {
      setErrorMessage(null);
      setBusyMessage('Simulating classified engineering What-If scenario...');
      const sim = await simulatePhase6Scenario({
        segmentCode: selectedSegmentCode || undefined,
        interventionTypeIds: whatIfIds,
      });
      setWhatIfResult(sim);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Scenario simulation failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleCreateCandidateModel = async () => {
    try {
      setErrorMessage(null);
      setBusyMessage('Evaluating 13 eligibility gates & building candidate model...');
      const res = await createPhase6CandidateModel(
        {
          changeReasons: ['Human-supervised candidate check from Phase 6 Research Workspace'],
        },
        currentActor
      );
      const mdls = await fetchPhase6Models(true);
      setModelsData(mdls);
      if (res.created) {
        setSuccessMessage(`Created shadow candidate model ${res.model.version} (${res.model.modelId}).`);
      } else {
        setSuccessMessage(`${res.status}: ${res.reason}`);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Candidate model creation failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleShadowEvaluate = async (modelId: string) => {
    try {
      setErrorMessage(null);
      setBusyMessage(`Running side-by-side shadow ranking evaluation for ${modelId}...`);
      await shadowEvaluatePhase6Model(modelId, currentActor);
      setModelsData(await fetchPhase6Models(true));
      setSuccessMessage(`Shadow evaluation completed for ${modelId} (production unaffected).`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Shadow evaluation failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handlePromoteModel = async (modelId: string) => {
    try {
      setErrorMessage(null);
      setBusyMessage(`Promoting candidate model ${modelId} under independent review...`);
      const res = await promotePhase6Model(modelId, 'Approved by independent reviewer', currentActor);
      setModelsData(await fetchPhase6Models(true));
      setSuccessMessage(`Promoted model ${res.model.version} to CURRENT_APPROVED.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Model promotion blocked.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRollbackModel = async (modelId: string) => {
    try {
      setErrorMessage(null);
      setBusyMessage(`Rolling back model ${modelId} and restoring parent version...`);
      const res = await rollbackPhase6Model(modelId, 'Safety governance rollback verification', currentActor);
      setModelsData(await fetchPhase6Models(true));
      setSuccessMessage(`Rolled back model; restored ${res.restoredVersion} (audit trail preserved).`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Rollback failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRunExperiments = async () => {
    try {
      setErrorMessage(null);
      setBusyMessage('Running 12 reproducible statistical experiments (Experiments A–L)...');
      const suite = await fetchPhase6Experiments();
      setExperimentsData(suite);
      setSuccessMessage(`Completed all 12 statistical experiments in ${suite.totalRuntimeMs} ms.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Experiments execution failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExport = async (format: 'json' | 'csv') => {
    try {
      setErrorMessage(null);
      const data = await exportPhase6Report(format);
      const blob = new Blob([format === 'csv' ? String(data) : JSON.stringify(data, null, 2)], {
        type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `speedtwin_v11_phase6_digital_twin_report.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setSuccessMessage(`Exported anonymised Phase 6 scientific report (${format.toUpperCase()}).`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Export failed.');
    }
  };

  // Prepare Recharts data for selected case before/after comparison
  const activeBase =
    selectedCase?.baselineVersions?.find((b: any) => b.version === selectedCase.activeBaselineVersion) ||
    selectedCase?.baselineVersions?.[0];
  const evalMethodA = selectedCase?.evaluationResult?.methods?.methodA_simpleBeforeAfter;
  const evalMethodC = selectedCase?.evaluationResult?.methods?.methodC_differenceInDifferences;

  const caseComparisonChartData =
    evalMethodA?.baselineValue != null && evalMethodA?.postValue != null
      ? [
          {
            group: 'Treated Segment',
            PreIntervention: evalMethodA.baselineValue,
            PostIntervention: evalMethodA.postValue,
          },
          ...(evalMethodC?.treatedBeforeMean != null && evalMethodC?.controlBeforeMean != null
            ? [
                {
                  group: 'Matched Untreated Control',
                  PreIntervention: evalMethodC.controlBeforeMean,
                  PostIntervention: evalMethodC.controlAfterMean,
                },
              ]
            : []),
        ]
      : [];

  const demoChartData = demoData
    ? [
        {
          scenario: 'Scenario A (Beneficial)',
          EffectKmh: demoData.scenarios.scenarioA_beneficial.evaluation.primaryEffectEstimate,
        },
        {
          scenario: 'Scenario B (Inconclusive)',
          EffectKmh: demoData.scenarios.scenarioB_insufficient.evaluation.primaryEffectEstimate,
        },
        {
          scenario: 'Scenario C (Adverse)',
          EffectKmh: demoData.scenarios.scenarioC_adverseConfounded.evaluation.primaryEffectEstimate,
        },
      ]
    : [];

  const budgetChartData = budgetResult
    ? [
        {
          strategy: 'Lowest-Cost',
          ExpectedIndex: budgetResult.strategies.lowestCostFirst.expectedMeasurableIndex,
          ConservativeLowerCI: budgetResult.strategies.lowestCostFirst.conservativeLowerBoundIndex,
        },
        {
          strategy: 'Highest-Risk',
          ExpectedIndex: budgetResult.strategies.highestScreeningRiskFirst.expectedMeasurableIndex,
          ConservativeLowerCI: budgetResult.strategies.highestScreeningRiskFirst.conservativeLowerBoundIndex,
        },
        {
          strategy: 'Evidence-Informed',
          ExpectedIndex: budgetResult.strategies.evidenceInformedOptimisation.expectedMeasurableIndex,
          ConservativeLowerCI: budgetResult.strategies.evidenceInformedOptimisation.conservativeLowerBoundIndex,
        },
        {
          strategy: 'Uncertainty-Aware',
          ExpectedIndex:
            budgetResult.strategies.conservativeUncertaintyAwareOptimisation.expectedMeasurableIndex,
          ConservativeLowerCI:
            budgetResult.strategies.conservativeUncertaintyAwareOptimisation.conservativeLowerBoundIndex,
        },
      ]
    : [];

  const filteredLibrary = (libraryData?.interventions || []).filter((item: any) =>
    libraryDomainFilter === 'ALL' ? true : item.domain === libraryDomainFilter
  );

  return (
    <div
      data-testid="intervention-learning-workspace"
      className="min-h-screen bg-[#04151C] text-slate-100 p-4 md:p-6 font-sans"
    >
      {/* Header */}
      <header className="max-w-7xl mx-auto mb-6 border-b border-teal-900/60 pb-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded bg-teal-950/80 border border-teal-800/60 text-teal-300 hover:bg-teal-900/60"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Main Dashboard
            </Link>
            <span className="text-xs uppercase tracking-wider px-2.5 py-0.5 rounded bg-emerald-950 border border-emerald-700/60 text-emerald-300">
              SpeedTwin V11 — Phase 6 Research Workspace
            </span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-white">
            Self-Learning Rural Road Safety Digital Twin &amp; Counterfactual Governance
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Track 1 (NH-332 &amp; SH-58): Closed-Loop Intervention Evaluation, Matched-Control DiD, Conservative
            Empirical-Bayes Shrinkage &amp; Human-Supervised Learning
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="text-xs">
            <label className="block text-[11px] text-slate-400 mb-0.5">Active Governance Role / Identity</label>
            <select
              data-testid="il-actor-select"
              value={actorPresetId}
              onChange={(e) => setActorPresetId(e.target.value)}
              className="bg-[#07222D] border border-teal-800/70 rounded px-2.5 py-1.5 text-xs text-slate-100"
            >
              {ACTOR_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={loadWorkspaceOverview}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-teal-900/50 border border-teal-700/60 text-xs text-teal-200 hover:bg-teal-800/60"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh State
          </button>
        </div>
      </header>

      {/* Empirical Honesty Status Bar */}
      <section
        data-testid="il-honesty-summary"
        className="max-w-7xl mx-auto mb-5 grid grid-cols-2 md:grid-cols-4 gap-3"
      >
        <div className="bg-[#07202B] border border-teal-900/70 rounded-lg p-3">
          <div className="text-[11px] text-slate-400">Real Implemented Interventions</div>
          <div className="text-lg font-bold text-white mt-0.5">
            {interventionsState?.empiricalSummary?.realImplementedCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">Physical highway field status</div>
        </div>
        <div className="bg-[#07202B] border border-teal-900/70 rounded-lg p-3">
          <div className="text-[11px] text-slate-400">Independently Evaluated (Real)</div>
          <div className="text-lg font-bold text-white mt-0.5">
            {interventionsState?.empiricalSummary?.realEvaluatedCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">Excludes simulated demos</div>
        </div>
        <div className="bg-[#07202B] border border-teal-900/70 rounded-lg p-3">
          <div className="text-[11px] text-slate-400">Approved Learning Outcomes</div>
          <div className="text-lg font-bold text-emerald-300 mt-0.5">
            {interventionsState?.empiricalSummary?.approvedLearningCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">
            Empirical learning active:{' '}
            {interventionsState?.empiricalSummary?.genuineEmpiricalLearningOccurred ? 'YES' : 'NO (Baseline)'}
          </div>
        </div>
        <div className="bg-[#07202B] border border-teal-900/70 rounded-lg p-3">
          <div className="text-[11px] text-slate-400">Active Production Model</div>
          <div className="text-sm font-mono font-semibold text-teal-300 mt-1 truncate">
            {modelsData?.activeProductionVersion || 'speedtwin-v11.6.0-baseline'}
          </div>
          <div className="text-[11px] text-slate-400">Legal speed limits immutable</div>
        </div>
      </section>

      {/* Feedback Alerts */}
      <div className="max-w-7xl mx-auto mb-4 space-y-2">
        {busyMessage && (
          <div className="px-3.5 py-2 rounded bg-sky-950/80 border border-sky-700/60 text-xs text-sky-200">
            {busyMessage}
          </div>
        )}
        {errorMessage && (
          <div
            data-testid="il-error-banner"
            className="px-3.5 py-2 rounded bg-rose-950/90 border border-rose-700/80 text-xs text-rose-200 flex items-center gap-2"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
        {successMessage && (
          <div
            data-testid="il-success-banner"
            className="px-3.5 py-2 rounded bg-emerald-950/80 border border-emerald-700/70 text-xs text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}
      </div>

      {/* Navigation Tabs */}
      <nav className="max-w-7xl mx-auto mb-6 flex flex-wrap gap-2">
        {[
          { id: 'LIFECYCLE', label: '1. Recommendations & Closed-Loop Lifecycle', icon: GitBranch },
          { id: 'DEMO', label: '2. 3-Scenario Hackathon Demo (Isolated)', icon: FlaskConical },
          { id: 'BUDGET_LIBRARY', label: '3. 5-Strategy Budget, What-If & Library', icon: BarChart3 },
          { id: 'GOVERNANCE', label: '4. Model Governance, Drift & Inspection Queue', icon: ShieldCheck },
          { id: 'EXPERIMENTS', label: '5. 12 Scientific Experiments (A–L) & Export', icon: Award },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`il-tab-${tab.id}`}
              onClick={() => {
                setActiveTab(tab.id as ActiveTab);
                if (tab.id === 'DEMO' && !demoData) handleLoadHackathonDemo();
                if (tab.id === 'BUDGET_LIBRARY' && !budgetResult) handleCompareBudget(budgetAmount);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition ${
                active
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-[#07202B] border-teal-900/70 text-slate-300 hover:bg-teal-950/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      <main className="max-w-7xl mx-auto space-y-6">
        {/* TAB 1: RECOMMENDATIONS & CLOSED-LOOP LIFECYCLE */}
        {activeTab === 'LIFECYCLE' && (
          <div className="space-y-6">
            {/* Corridor & Segment Picker */}
            <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Rural Pilot Corridor</label>
                <select
                  data-testid="il-corridor-select"
                  value={selectedCorridorId}
                  onChange={(e) => setSelectedCorridorId(e.target.value)}
                  className="w-full bg-[#04151C] border border-teal-800/70 rounded px-3 py-2 text-xs text-white"
                >
                  {corridors.map((c: any) => (
                    <option key={c._id || c.id} value={c._id || c.id}>
                      {c.name} ({c.highwayRef || c.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Road Segment ({segments.length} segments)</label>
                <select
                  data-testid="il-segment-select"
                  value={selectedSegmentCode}
                  onChange={(e) => setSelectedSegmentCode(e.target.value)}
                  className="w-full bg-[#04151C] border border-teal-800/70 rounded px-3 py-2 text-xs text-white"
                >
                  {segments.map((s: any) => (
                    <option key={s.segmentCode} value={s.segmentCode}>
                      {s.segmentCode} — {s.primaryContext} | Class: {s.quickSummary?.decisionClass || 'MONITOR'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Context-Aware Evidence-Informed Recommendations */}
            <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Context-Aware Evidence-Informed Intervention Ranking ({selectedSegmentCode || 'Loading...'})
                  </h2>
                  <p className="text-xs text-slate-400">{recommendationsData?.legalConstraintNotice}</p>
                </div>
                <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-teal-950 border border-teal-800 text-teal-300">
                  Model: {recommendationsData?.modelVersion || 'speedtwin-v11.6.0-baseline'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table data-testid="il-recommendations-table" className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-teal-900/70 text-slate-400">
                      <th className="py-2 pr-3">Adj. Rank</th>
                      <th className="py-2 pr-3">Orig. Rank</th>
                      <th className="py-2 pr-3">Intervention &amp; Domain</th>
                      <th className="py-2 pr-3">Score (Orig → Adj)</th>
                      <th className="py-2 pr-3">Est. Cost (INR)</th>
                      <th className="py-2">Evidence Provenance &amp; Explanation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-teal-950/80">
                    {(recommendationsData?.recommendations || []).map((rec: any) => (
                      <tr key={rec.interventionTypeId} className="hover:bg-teal-950/30">
                        <td className="py-2.5 pr-3 font-bold text-emerald-300">#{rec.evidenceAdjustedRank}</td>
                        <td className="py-2.5 pr-3 text-slate-400">
                          #{rec.originalRank}{' '}
                          {rec.rankDelta !== 0 && (
                            <span className={rec.rankDelta > 0 ? 'text-emerald-400' : 'text-rose-400'}>
                              ({rec.rankDelta > 0 ? `+${rec.rankDelta}` : rec.rankDelta})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-white">{rec.interventionName}</div>
                          <div className="text-[11px] text-teal-400">{rec.domain}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono">
                          {rec.originalScore} → <span className="text-white">{rec.evidenceAdjustedScore}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div>₹{Number(rec.estimatedCostINR || 0).toLocaleString('en-IN')}</div>
                          <div className="text-[10px] text-amber-300">{rec.estimatedCostSource}</div>
                        </td>
                        <td className="py-2.5 text-slate-300 max-w-md">{rec.explanation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Closed-Loop Lifecycle Proposal & Inspector */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Create Proposal */}
              <div className="lg:col-span-5 bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-emerald-400" />
                  Propose Closed-Loop Engineering Intervention
                </h3>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">PS1 Library Intervention</label>
                  <select
                    data-testid="il-proposal-type-select"
                    value={proposalTypeId}
                    onChange={(e) => setProposalTypeId(e.target.value)}
                    className="w-full bg-[#04151C] border border-teal-800/70 rounded px-2.5 py-2 text-xs text-white"
                  >
                    {(libraryData?.interventions || []).map((item: any) => (
                      <option key={item.interventionTypeId} value={item.interventionTypeId}>
                        [{item.domain}] {item.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Identified Rural Safety Deficiency</label>
                  <textarea
                    data-testid="il-proposal-problem-input"
                    rows={2}
                    value={proposalProblem}
                    onChange={(e) => setProposalProblem(e.target.value)}
                    className="w-full bg-[#04151C] border border-teal-800/70 rounded px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  data-testid="il-create-proposal-btn"
                  onClick={handleCreateProposal}
                  className="w-full py-2 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-slate-950"
                >
                  Create Intervention Proposal on {selectedSegmentCode || 'Selected Segment'}
                </button>

                <div className="pt-2 border-t border-teal-900/60">
                  <div className="text-xs font-medium text-slate-300 mb-2">
                    Active Non-Simulated Proposals ({interventionsState?.interventions?.length || 0})
                  </div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto">
                    {(interventionsState?.interventions || []).length === 0 && (
                      <div className="text-xs text-slate-400 italic">
                        No physical corridor interventions recorded yet. Create a proposal above to inspect the 15-state
                        lifecycle.
                      </div>
                    )}
                    {(interventionsState?.interventions || []).map((item: any) => (
                      <button
                        key={item.interventionId}
                        type="button"
                        onClick={() => setSelectedCase(item)}
                        className={`w-full text-left p-2 rounded border text-xs ${
                          selectedCase?.interventionId === item.interventionId
                            ? 'bg-teal-900/50 border-emerald-400 text-white'
                            : 'bg-[#04151C] border-teal-900/60 text-slate-300'
                        }`}
                      >
                        <div className="flex justify-between font-mono text-[11px]">
                          <span>{item.interventionId}</span>
                          <span className="text-emerald-300">{item.status}</span>
                        </div>
                        <div className="truncate text-slate-300 mt-0.5">
                          {item.segmentCode} — {item.interventionName}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Selected Case Lifecycle Controls & Counterfactual Chart */}
              <div className="lg:col-span-7 bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-4">
                {!selectedCase ? (
                  <div className="text-xs text-slate-400 py-10 text-center">
                    Select or create an intervention proposal to manage SHA-256 baseline freezing, independent review
                    transitions, matched-control pairing, and counterfactual evaluation.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-900/60 pb-3">
                      <div>
                        <div className="text-xs font-mono text-teal-300">{selectedCase.interventionId}</div>
                        <h3 className="text-sm font-bold text-white">{selectedCase.interventionName}</h3>
                        <div className="text-xs text-slate-400">
                          Segment: {selectedCase.segmentCode} | Creator: {selectedCase.createdBy}
                        </div>
                      </div>
                      <span
                        data-testid="il-case-status"
                        className="px-2.5 py-1 rounded bg-emerald-950 border border-emerald-600/70 text-xs font-mono text-emerald-300"
                      >
                        {selectedCase.status}
                      </span>
                    </div>

                    {/* Closed-Loop Step Actions */}
                    <div className="space-y-2">
                      <div className="text-xs text-slate-400">
                        Closed-Loop Governance Actions (Self-Approval &amp; Stage-Skipping Strictly Blocked):
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          data-testid="il-step-review-btn"
                          onClick={() => handleTransition('UNDER_ENGINEERING_REVIEW')}
                          className="px-2.5 py-1.5 rounded bg-teal-950 border border-teal-700 text-xs hover:bg-teal-900"
                        >
                          1. Submit Engineering Review
                        </button>
                        <button
                          type="button"
                          data-testid="il-step-approve-btn"
                          onClick={() => handleTransition('APPROVED')}
                          className="px-2.5 py-1.5 rounded bg-teal-950 border border-teal-700 text-xs hover:bg-teal-900"
                        >
                          2. Approve (Independent Reviewer)
                        </button>
                        <button
                          type="button"
                          data-testid="il-freeze-baseline-btn"
                          onClick={handleFreezeBaseline}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-sky-950 border border-sky-600 text-xs text-sky-200 hover:bg-sky-900"
                        >
                          <Lock className="w-3 h-3" />
                          3. Freeze SHA-256 Baseline
                        </button>
                        <button
                          type="button"
                          data-testid="il-step-inprogress-btn"
                          onClick={() => handleTransition('IMPLEMENTATION_IN_PROGRESS')}
                          className="px-2.5 py-1.5 rounded bg-teal-950 border border-teal-700 text-xs hover:bg-teal-900"
                        >
                          4. Start Implementation
                        </button>
                        <button
                          type="button"
                          data-testid="il-step-implemented-btn"
                          onClick={() => handleTransition('IMPLEMENTED')}
                          className="px-2.5 py-1.5 rounded bg-teal-950 border border-teal-700 text-xs hover:bg-teal-900"
                        >
                          5. Mark Implemented
                        </button>
                        <button
                          type="button"
                          data-testid="il-step-verify-btn"
                          onClick={() => handleTransition('IMPLEMENTATION_VERIFIED')}
                          className="px-2.5 py-1.5 rounded bg-teal-950 border border-teal-700 text-xs hover:bg-teal-900"
                        >
                          6. Verify Physical Implementation
                        </button>
                        <button
                          type="button"
                          data-testid="il-evaluate-btn"
                          onClick={handleRecordMonitoringAndEvaluate}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white"
                        >
                          <Play className="w-3 h-3" />
                          7. Record Post-Monitoring &amp; Evaluate DiD
                        </button>
                      </div>
                    </div>

                    {/* Frozen Baseline Checksum Summary */}
                    {activeBase && (
                      <div
                        data-testid="il-baseline-summary"
                        className="p-2.5 rounded bg-[#04151C] border border-sky-900/70 text-xs space-y-1"
                      >
                        <div className="flex justify-between">
                          <span className="font-semibold text-sky-300">
                            Immutable Baseline v{activeBase.version} (Total versions:{' '}
                            {selectedCase.baselineVersions?.length})
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            Mean Speed: {activeBase.metrics?.meanOperatingSpeedKmh ?? 'N/A'} km/h
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 break-all">
                          SHA-256: {activeBase.integrityChecksum}
                        </div>
                      </div>
                    )}

                    {/* Counterfactual Evaluation Results & Recharts Chart */}
                    {selectedCase.evaluationResult && (
                      <div data-testid="il-evaluation-card" className="space-y-3 pt-2 border-t border-teal-900/60">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          <div className="p-2.5 rounded bg-[#04151C] border border-teal-900/60">
                            <div className="text-slate-400">Selected Method</div>
                            <div className="font-mono font-semibold text-teal-300 mt-0.5">
                              {selectedCase.evaluationResult.selectedMethod}
                            </div>
                          </div>
                          <div className="p-2.5 rounded bg-[#04151C] border border-teal-900/60">
                            <div className="text-slate-400">Primary Effect (95% CI)</div>
                            <div className="font-mono font-bold text-white mt-0.5">
                              {selectedCase.evaluationResult.primaryEffectEstimate} km/h [
                              {(selectedCase.evaluationResult.primaryCi95 || []).join(', ')}]
                            </div>
                          </div>
                          <div className="p-2.5 rounded bg-[#04151C] border border-teal-900/60">
                            <div className="text-slate-400">13-Gate Learning Eligibility</div>
                            <div className="font-mono font-semibold text-emerald-300 mt-0.5">
                              {selectedCase.learningEligibility?.status}
                            </div>
                          </div>
                        </div>

                        {controlMatchData?.selectedControl && (
                          <div className="text-[11px] text-slate-300">
                            Matched Untreated Control Segment:{' '}
                            <span className="font-mono text-teal-300">
                              {controlMatchData.selectedControl.segmentCode}
                            </span>{' '}
                            (Covariate Distance: {controlMatchData.selectedControl.covariateDistance},{' '}
                            {controlMatchData.selectedControl.balanceQuality})
                          </div>
                        )}

                        {caseComparisonChartData.length > 0 && (
                          <div className="h-52 w-full bg-[#04151C] rounded-lg p-2 border border-teal-900/50">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={caseComparisonChartData}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#134e4a" />
                                <XAxis dataKey="group" stroke="#94a3b8" fontSize={11} />
                                <YAxis stroke="#94a3b8" fontSize={11} unit=" km/h" />
                                <Tooltip
                                  contentStyle={{ backgroundColor: '#04151C', borderColor: '#0f766e', fontSize: 12 }}
                                />
                                <Legend wrapperStyle={{ fontSize: 11 }} />
                                <Bar dataKey="PreIntervention" name="Pre-Intervention (km/h)" fill="#38bdf8" />
                                <Bar dataKey="PostIntervention" name="Post-Intervention (km/h)" fill="#34d399" />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: 3-SCENARIO HACKATHON DEMONSTRATION (ISOLATED) */}
        {activeTab === 'DEMO' && (
          <div className="space-y-5">
            <div
              data-testid="il-demo-banner"
              className="p-4 rounded-xl bg-amber-950/80 border-2 border-amber-500 text-amber-200 flex items-start gap-3"
            >
              <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold tracking-wide uppercase">
                  SIMULATED RESEARCH DEMONSTRATION — NOT REAL-WORLD INTERVENTION EVIDENCE
                </div>
                <p className="text-xs text-amber-200/90 mt-1">
                  Scenarios A, B, and C execute live through SpeedTwin&apos;s real Difference-in-Differences,
                  confounding detector, 13-check learning eligibility engine, and empirical-Bayes zero-prior shrinkage
                  math, but are permanently quarantined (`isSimulatedDemo: true`) and strictly blocked from production
                  model promotion.
                </p>
              </div>
            </div>

            <div className="flex justify-between items-center">
              <div className="text-xs text-slate-300">
                Target Pilot Segment:{' '}
                <span className="font-mono text-teal-300">{demoData?.targetSegmentCode || 'NH-332'}</span> | Matched
                Control:{' '}
                <span className="font-mono text-teal-300">
                  {demoData?.matchedControlSegment?.segmentCode || 'Auto-matched'}
                </span>
              </div>
              <button
                type="button"
                data-testid="il-run-demo-btn"
                onClick={handleLoadHackathonDemo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
              >
                <Play className="w-3.5 h-3.5" />
                Re-Run Live 3-Scenario Calculation
              </button>
            </div>

            {demoData && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    demoData.scenarios.scenarioA_beneficial,
                    demoData.scenarios.scenarioB_insufficient,
                    demoData.scenarios.scenarioC_adverseConfounded,
                  ].map((sc: any) => (
                    <div
                      key={sc.label}
                      className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-2 text-xs"
                    >
                      <div className="font-bold text-white">{sc.label}</div>
                      <div className="text-slate-400">
                        Method: <span className="font-mono text-teal-300">{sc.evaluation.selectedMethod}</span>
                      </div>
                      <div>
                        Effect Estimate:{' '}
                        <span className="font-mono font-bold text-white">
                          {sc.evaluation.primaryEffectEstimate} km/h
                        </span>{' '}
                        <span className="text-slate-400">
                          (95% CI: [{(sc.evaluation.primaryCi95 || []).join(', ')}])
                        </span>
                      </div>
                      <div>
                        Direction:{' '}
                        <span className="font-mono text-amber-300">
                          {sc.evaluation.directionAssessment?.direction}
                        </span>
                      </div>
                      <div>
                        Isolated Shadow Gate:{' '}
                        <span className="font-mono text-emerald-300">{sc.isolatedShadowEligibility?.status}</span>
                      </div>
                      <div className="text-[11px] text-rose-300">
                        Production Promotion Blocked: YES (`SIMULATED_DEMO_BLOCKED`)
                      </div>
                    </div>
                  ))}
                </div>

                {/* Scenario Effect Chart + Shadow Ranking Shift */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4">
                    <h3 className="text-xs font-semibold text-white mb-2">
                      Counterfactual Effect Comparison Across Scenarios A, B &amp; C (km/h)
                    </h3>
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={demoChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#134e4a" />
                          <XAxis dataKey="scenario" stroke="#94a3b8" fontSize={11} />
                          <YAxis stroke="#94a3b8" fontSize={11} />
                          <Tooltip
                            contentStyle={{ backgroundColor: '#04151C', borderColor: '#0f766e', fontSize: 12 }}
                          />
                          <Bar dataKey="EffectKmh" name="Counterfactual Speed Delta (km/h)" fill="#f59e0b" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-3">
                    <h3 className="text-xs font-semibold text-white">
                      Isolated Shadow Ranking Shift (Beneficial Boosted, Adverse Demoted — Production Untouched)
                    </h3>
                    <div className="space-y-2 text-xs">
                      {(demoData.isolatedShadowLearningPreview?.shadowAdjustedTop3 || []).map((r: any) => (
                        <div
                          key={r.interventionTypeId}
                          className="p-2.5 rounded bg-[#04151C] border border-teal-900/60"
                        >
                          <div className="flex justify-between font-medium">
                            <span className="text-white">
                              #{r.evidenceAdjustedRank} {r.interventionName}
                            </span>
                            <span className="font-mono text-emerald-300">
                              Orig #{r.originalRank} ({r.evidenceAdjustmentPts >= 0 ? '+' : ''}
                              {r.evidenceAdjustmentPts} pts)
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1">{r.explanation}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: 5-STRATEGY BUDGET, WHAT-IF & 5-DOMAIN LIBRARY */}
        {activeTab === 'BUDGET_LIBRARY' && (
          <div className="space-y-6">
            <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    5-Strategy Uncertainty-Aware Corridor Budget Optimisation
                  </h2>
                  <p className="text-xs text-slate-400">
                    Compares Lowest-Cost, Highest-Risk, MCKP, Evidence-Informed, and Conservative Lower-CI strategies
                    (no fabricated lives-saved claims).
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[50000, 100000, 500000, 1000000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      data-testid={`il-budget-btn-${amt}`}
                      onClick={() => handleCompareBudget(amt)}
                      className={`px-3 py-1.5 rounded text-xs font-mono border ${
                        budgetAmount === amt
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-[#04151C] border-teal-800 text-slate-300'
                      }`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>

              {budgetResult && (
                <div data-testid="il-budget-results" className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
                  <div className="h-56 bg-[#04151C] rounded-lg p-2 border border-teal-900/50">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={budgetChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#134e4a" />
                        <XAxis dataKey="strategy" stroke="#94a3b8" fontSize={11} />
                        <YAxis stroke="#94a3b8" fontSize={11} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#04151C', borderColor: '#0f766e', fontSize: 12 }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="ExpectedIndex" name="Expected Measurable Index" fill="#2dd4bf" />
                        <Bar dataKey="ConservativeLowerCI" name="Conservative Lower-Bound Index" fill="#818cf8" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="p-2.5 rounded bg-[#04151C] border border-amber-800/50 text-amber-200 text-[11px]">
                      {budgetResult.noFabricatedLivesSavedNotice}
                    </div>
                    {[
                      budgetResult.strategies.lowestCostFirst,
                      budgetResult.strategies.highestScreeningRiskFirst,
                      budgetResult.strategies.evidenceInformedOptimisation,
                      budgetResult.strategies.conservativeUncertaintyAwareOptimisation,
                    ].map((st: any) => (
                      <div
                        key={st.strategyName}
                        className="p-2.5 rounded bg-[#04151C] border border-teal-900/60 flex justify-between"
                      >
                        <div>
                          <div className="font-semibold text-white">{st.strategyName}</div>
                          <div className="text-[11px] text-slate-400">
                            Selected: {st.selectedCount} treatments across {st.segmentsCovered} segments | Cost: ₹
                            {Number(st.totalCostINR).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-emerald-300">Exp: {st.expectedMeasurableIndex}</div>
                          <div className="text-indigo-300 text-[11px]">Low-CI: {st.conservativeLowerBoundIndex}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Classified What-If Simulator */}
            <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-white">Classified Engineering What-If Scenario Simulator</h3>
                  <p className="text-xs text-slate-400">
                    Explicitly distinguishes HYPOTHETICAL_SCENARIO from EMPIRICALLY_INFORMED_ESTIMATE.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="il-whatif-btn"
                  onClick={handleSimulateWhatIf}
                  className="px-3 py-1.5 rounded bg-teal-700 hover:bg-teal-600 text-xs font-semibold text-white"
                >
                  Simulate Selected Bundle ({whatIfIds.length})
                </button>
              </div>
              {whatIfResult && (
                <div
                  data-testid="il-whatif-result"
                  className="p-3 rounded bg-[#04151C] border border-teal-800/70 text-xs space-y-1.5"
                >
                  <div className="flex justify-between">
                    <span className="font-mono font-bold text-amber-300">
                      Classification: {whatIfResult.scenarioClassification}
                    </span>
                    <span>
                      Est. Bundle Cost: ₹{Number(whatIfResult.totalEstimatedCostINR).toLocaleString('en-IN')} (HYPOTHETICAL_DEMO)
                    </span>
                  </div>
                  <div className="text-slate-300">{whatIfResult.caveat}</div>
                </div>
              )}
            </div>

            {/* 5-Domain PS1 Intervention Knowledge Library */}
            <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-teal-400" />
                  5-Domain PS1 Rural Intervention Knowledge Library ({libraryData?.totalInterventions || 0} treatments)
                </h3>
                <select
                  value={libraryDomainFilter}
                  onChange={(e) => setLibraryDomainFilter(e.target.value)}
                  className="bg-[#04151C] border border-teal-800 rounded px-2.5 py-1 text-xs text-white"
                >
                  <option value="ALL">All 5 PS1 Domains</option>
                  <option value="SPEED_MANAGEMENT">Speed Management</option>
                  <option value="ROAD_DESIGN">Road Design</option>
                  <option value="LOW_COST_ENFORCEMENT">Low-Cost Enforcement</option>
                  <option value="SIGNAGE">Signage</option>
                  <option value="NIGHT_VISIBILITY">Night Visibility</option>
                </select>
              </div>
              <div className="text-[11px] text-amber-300">{libraryData?.costDisclaimer}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-96 overflow-y-auto">
                {filteredLibrary.map((item: any) => {
                  const checked = whatIfIds.includes(item.interventionTypeId);
                  return (
                    <div
                      key={item.interventionTypeId}
                      className="p-3 rounded bg-[#04151C] border border-teal-900/60 text-xs space-y-1"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <span className="text-[10px] font-mono text-teal-400">{item.domain}</span>
                          <div className="font-semibold text-white">{item.name}</div>
                        </div>
                        <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setWhatIfIds((prev) =>
                                checked
                                  ? prev.filter((x) => x !== item.interventionTypeId)
                                  : [...prev, item.interventionTypeId]
                              )
                            }
                          />
                          What-If
                        </label>
                      </div>
                      <div className="text-slate-400">{item.expectedMechanism}</div>
                      <div className="text-[11px] text-slate-400">
                        Refs: {(item.references || []).join('; ')} | Est: ₹
                        {Number(item.estimatedCostINR).toLocaleString('en-IN')} ({item.estimatedCostSource})
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: GOVERNANCE, DRIFT & ACTIVE INSPECTION */}
        {activeTab === 'GOVERNANCE' && (
          <div className="space-y-6">
            <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Human-Supervised Model Versioning, Shadow Evaluation &amp; Rollback
                  </h2>
                  <p className="text-xs text-slate-400">
                    No automatic silent production learning. Candidate models require 13-gate eligibility, shadow
                    evaluation, and independent reviewer promotion.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="il-create-candidate-btn"
                  onClick={handleCreateCandidateModel}
                  className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 text-xs font-semibold"
                >
                  Check Eligible Evidence &amp; Propose Candidate Model
                </button>
              </div>

              <div className="space-y-2 text-xs">
                {(modelsData?.models || []).length === 0 && (
                  <div className="p-3 rounded bg-[#04151C] border border-teal-900/60 text-slate-300">
                    Active Baseline: <span className="font-mono text-teal-300">speedtwin-v11.6.0-baseline</span> (0
                    candidate models created yet — production recommendations unchanged).
                  </div>
                )}
                {(modelsData?.models || []).map((m: any) => (
                  <div
                    key={m.modelId}
                    className="p-3 rounded bg-[#04151C] border border-teal-900/70 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                  >
                    <div>
                      <div className="font-mono font-bold text-white">
                        {m.version} ({m.modelId}) —{' '}
                        <span className="text-emerald-300">{m.status}</span>
                        {m.isSimulatedDemo && (
                          <span className="ml-2 text-amber-300">[SIMULATED_SHADOW_ONLY]</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Creator: {m.createdBy} | Parent: {m.parentVersion} | Eligible cases:{' '}
                        {m.eligibleEvidenceIds?.length || 0}
                      </div>
                      {m.shadowEvaluation && (
                        <div className="text-[11px] text-teal-300 mt-1">
                          Shadow Eval: {m.shadowEvaluation.segmentsEvaluated} segs | Stability:{' '}
                          {m.shadowEvaluation.rankingStabilityPct}% | Top-1 switches:{' '}
                          {m.shadowEvaluation.top1SwitchesCount}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleShadowEvaluate(m.modelId)}
                        className="px-2.5 py-1 rounded bg-sky-950 border border-sky-700 text-sky-200 hover:bg-sky-900"
                      >
                        Shadow Evaluate
                      </button>
                      {(m.status === 'SHADOW' || m.status === 'CANDIDATE') && (
                        <button
                          type="button"
                          onClick={() => handlePromoteModel(m.modelId)}
                          className="px-2.5 py-1 rounded bg-emerald-800 hover:bg-emerald-700 text-white"
                        >
                          Promote (Independent Reviewer)
                        </button>
                      )}
                      {(m.status === 'CURRENT_APPROVED' || m.status === 'SHADOW') && (
                        <button
                          type="button"
                          onClick={() => handleRollbackModel(m.modelId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-950 border border-rose-700 text-rose-200 hover:bg-rose-900"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Rollback
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Drift Monitor & Active Inspection Queue */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-2 text-xs">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <TrendingDown className="w-4 h-4 text-sky-400" />
                  6-State Model Drift &amp; Evidence Freshness Monitor
                </h3>
                <div className="p-3 rounded bg-[#04151C] border border-teal-900/60 space-y-1">
                  <div>
                    Drift Status: <span className="font-mono font-bold text-teal-300">{driftData?.status}</span>
                  </div>
                  <div>Linked Prediction-Observation Pairs: {driftData?.linkedPredictionObservations ?? 0}</div>
                  <div>Automatic Production Weight Update Executed: FALSE (Strictly Human-Supervised)</div>
                  <div className="text-slate-400">{driftData?.reason || driftData?.caveat}</div>
                </div>
              </div>

              <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-2 text-xs">
                <h3 className="text-sm font-semibold text-white">
                  Active Field Inspection Evidence-Gap Prioritisation (Top Segments)
                </h3>
                <p className="text-[11px] text-slate-400">{inspectionData?.methodologyNote}</p>
                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {(inspectionData?.rankedQueue || []).slice(0, 6).map((item: any) => (
                    <div key={item.segmentCode} className="p-2 rounded bg-[#04151C] border border-teal-900/60">
                      <div className="flex justify-between font-mono">
                        <span className="text-white">{item.segmentCode}</span>
                        <span className="text-emerald-300">Priority: {item.heuristicInfoGainScore}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {item.decisionClass} | Missing: {(item.missingFields || []).join(', ') || 'None'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: 12 SCIENTIFIC EXPERIMENTS & EXPORT */}
        {activeTab === 'EXPERIMENTS' && (
          <div className="bg-[#07202B] border border-teal-900/70 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  12 Reproducible Statistical Verification Experiments (Experiments A–L)
                </h2>
                <p className="text-xs text-slate-400">
                  Explicitly classified as SYNTHETIC_STATISTICAL_BENCHMARK (`isEmpiricalFieldValidation: false`).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="il-run-experiments-btn"
                  onClick={handleRunExperiments}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 text-xs font-semibold"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run Experiments A–L
                </button>
                <button
                  type="button"
                  data-testid="il-export-json-btn"
                  onClick={() => handleExport('json')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-teal-900/70 border border-teal-700 text-xs text-teal-100"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Anonymised JSON
                </button>
                <button
                  type="button"
                  data-testid="il-export-csv-btn"
                  onClick={() => handleExport('csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-teal-900/70 border border-teal-700 text-xs text-teal-100"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Anonymised CSV
                </button>
              </div>
            </div>

            {experimentsData && (
              <div data-testid="il-experiments-results" className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {Object.entries(experimentsData.experiments || {}).map(([key, val]: [string, any]) => (
                  <div key={key} className="p-3 rounded bg-[#04151C] border border-teal-900/60">
                    <div className="font-mono font-semibold text-teal-300 mb-1">{key}</div>
                    <pre className="text-[11px] text-slate-300 whitespace-pre-wrap overflow-x-auto">
                      {JSON.stringify(val, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
