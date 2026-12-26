import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Undo2, RotateCcw, AlertTriangle, Check } from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  INTERVENTION_CATEGORIES,
  INTERVENTION_CATEGORY_MAP,
  CONCEPT_BY_ID,
  formatINR,
  formatINRCompact,
  getConceptScreeningNotes,
  validateIndicativeCostINR,
} from '../../../adapters/strategyAdapter.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import { isBackendConfigured, speedtwinApi } from '../../../services/speedtwinApiClient.js';
import { useStrategyStudio } from '../StrategyContext.jsx';
import StrategyRoadScene from '../StrategyRoadScene.jsx';
import {
  AddInterventionButton,
  RemoveInterventionButton,
  RunSimulationButton,
  LocateMapButton,
  HangingDetailTab,
  SegmentNavArrows,
  TreatmentObjectGlyph,
} from '../StrategyControls.jsx';

export default function InterventionPlannerSection({ strategyData, corridorDrafts }) {
  const reducedMotion = useReducedMotionPref();
  const { locateOnMap, openDetailPanel, detailPanel } = useStrategyStudio();

  const [activeCatId, setActiveCatId] = useState(INTERVENTION_CATEGORIES[0].id);
  const [costInput, setCostInput] = useState('');
  const [costError, setCostError] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [phase6Recs, setPhase6Recs] = useState(null);

  const selectedSegmentId = useAppStore((s) => s.strategy.selectedSegmentId);
  const activePreviewConceptId = useAppStore((s) => s.strategy.activePreviewConceptId);
  const draftUndoStack = useAppStore((s) => s.strategy.draftUndoStack);

  const setStrategySelectedSegment = useAppStore((s) => s.setStrategySelectedSegment);
  const setStrategyActivePreviewConcept = useAppStore((s) => s.setStrategyActivePreviewConcept);
  const addStrategyDraftIntervention = useAppStore((s) => s.addStrategyDraftIntervention);
  const removeStrategyDraftIntervention = useAppStore((s) => s.removeStrategyDraftIntervention);
  const undoStrategyDraft = useAppStore((s) => s.undoStrategyDraft);
  const clearStrategyDraftsForCorridor = useAppStore((s) => s.clearStrategyDraftsForCorridor);
  const initStrategyScenarioForSegment = useAppStore((s) => s.initStrategyScenarioForSegment);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);

  // Keep studio alive immediately by defaulting to the top priority segment when none is selected
  const activeSegment = useMemo(() => {
    return (
      strategyData.segments.find((s) => s.id === selectedSegmentId) ||
      strategyData.prioritySegments[0] ||
      strategyData.segments[0] ||
      null
    );
  }, [strategyData.segments, strategyData.prioritySegments, selectedSegmentId]);

  useEffect(() => {
    if (!selectedSegmentId && activeSegment) {
      setStrategySelectedSegment(activeSegment.id, { focusMap: false });
    }
  }, [selectedSegmentId, activeSegment, setStrategySelectedSegment]);

  useEffect(() => {
    if (!isBackendConfigured() || !activeSegment?.segmentCode) {
      setPhase6Recs(null);
      return undefined;
    }
    let active = true;
    speedtwinApi.digitalTwinPhase6.recommendations(activeSegment.segmentCode).then((res) => {
      if (active && res.ok && res.data) {
        setPhase6Recs(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [activeSegment?.segmentCode]);

  const activeSegmentIndex = useMemo(
    () => (activeSegment ? strategyData.segments.findIndex((s) => s.id === activeSegment.id) : -1),
    [strategyData.segments, activeSegment]
  );

  const selectedSegmentDrafts = useMemo(
    () => (activeSegment ? corridorDrafts.filter((d) => d.segmentId === activeSegment.id) : []),
    [corridorDrafts, activeSegment]
  );

  const activeCategory =
    INTERVENTION_CATEGORY_MAP[activeCatId] || INTERVENTION_CATEGORIES[0];

  const previewConcept = activePreviewConceptId ? CONCEPT_BY_ID[activePreviewConceptId] : null;
  const screeningNotes = useMemo(
    () =>
      activeSegment && previewConcept
        ? getConceptScreeningNotes(activeSegment, previewConcept.id)
        : [],
    [activeSegment, previewConcept]
  );

  const existingDraftForPreview = useMemo(
    () =>
      previewConcept
        ? selectedSegmentDrafts.find((d) => d.conceptId === previewConcept.id) || null
        : null,
    [previewConcept, selectedSegmentDrafts]
  );

  const handleStepSegment = (delta) => {
    const nextIdx = activeSegmentIndex + delta;
    if (nextIdx < 0 || nextIdx >= strategyData.segments.length) return;
    setStrategySelectedSegment(strategyData.segments[nextIdx].id, { focusMap: true });
  };

  const handleAddDraft = () => {
    if (!activeSegment || !previewConcept || existingDraftForPreview) return;
    const costCheck = validateIndicativeCostINR(costInput);
    if (!costCheck.valid) {
      setCostError(costCheck.error);
      return;
    }
    setCostError('');
    addStrategyDraftIntervention({
      segment: activeSegment,
      conceptId: previewConcept.id,
      indicativeCostINR: costCheck.value,
      notes: notesInput,
    });
    setCostInput('');
    setNotesInput('');
  };

  const openSpecsSheet = () => {
    openDetailPanel({
      id: 'planner-specs',
      kicker: previewConcept ? previewConcept.categoryLabel : 'Engineering Catalogue',
      title: previewConcept ? previewConcept.title : 'Treatment Specifications & Constraints',
      subtitle: activeSegment
        ? `Segment ${activeSegment.segmentNumber} · ${activeSegment.roadContext}`
        : strategyData.corridor.code,
      render: () => (
        <div className="space-y-4">
          {phase6Recs?.recommendations?.length > 0 && (
            <div className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFF9F6] p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-sign text-[10.5px] font-bold tracking-[0.05em] text-[#B83F59]">
                  PHASE 6 EVIDENCE-INFORMED RANKING ({phase6Recs.modelVersion || 'baseline'})
                </span>
                <span className="font-mono text-[10px] text-[#6E4458]">
                  {phase6Recs.recommendations.length} matched
                </span>
              </div>
              {phase6Recs.recommendations.slice(0, 3).map((rec) => (
                <div key={rec.interventionTypeId} className="flex items-center justify-between gap-2 text-[11.5px] text-[#452637]">
                  <span className="truncate font-medium">#{rec.evidenceAdjustedRank} {rec.name}</span>
                  <span className="shrink-0 font-mono text-[10.5px] text-[#6E4458]">
                    {rec.expectedSpeedReductionRangeKmh
                      ? `${rec.expectedSpeedReductionRangeKmh[0]}–${rec.expectedSpeedReductionRangeKmh[1]} km/h`
                      : rec.evidenceState || 'LITERATURE_PRIOR'}
                  </span>
                </div>
              ))}
            </div>
          )}
          {previewConcept ? (
            <>
              <div className="flex items-start gap-3">
                <div className="shrink-0 rounded-xl border border-[#E3A7AF]/80 bg-[#FFF5F2] p-2">
                  <TreatmentObjectGlyph
                    conceptId={previewConcept.id}
                    categoryId={previewConcept.categoryId}
                    size={36}
                  />
                </div>
                <div>
                  <p className="text-[#452637] font-medium">{previewConcept.summary}</p>
                  <p className="mt-1 text-[11px] text-[#9A687A]">
                    {previewConcept.assumptionStatus}
                  </p>
                </div>
              </div>

              <div className="border-t border-[#E3A7AF]/60 pt-3 space-y-1.5">
                <div className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#B83F59]">
                  Field Verification Requirement
                </div>
                <p className="text-[#452637]">{previewConcept.verificationHint}</p>
              </div>

              {screeningNotes.length > 0 && (
                <div className="rounded-xl border border-[#E8C47C] bg-[#FFF7E6] p-3 space-y-1.5 text-[11.5px] text-[#92400E]">
                  <div className="font-semibold text-[#452637]">Segment Screening Alerts</div>
                  {screeningNotes.map((n, i) => (
                    <p key={i}>• {n}</p>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-[#6E4458]">
              Select any physical intervention object in the toolkit below to inspect its field
              verification requirements, segment compatibility alerts, and live placement preview.
            </p>
          )}
          <div className="border-t border-[#E3A7AF]/60 pt-3 text-[11px] text-[#6E4458]">
            Preliminary planning options require on-site geometric survey verification prior to
            statutory speed-limit notification or civil engineering approval.
          </div>
        </div>
      ),
    });
  };

  const openEvidenceSheet = () => {
    if (!activeSegment) return;
    const dec = DECISION_META[activeSegment.decision] || DECISION_META.CANNOT_ASSESS;
    openDetailPanel({
      id: 'planner-evidence',
      kicker: `Read-Only Baseline · ${strategyData.corridor.code}`,
      title: `Segment ${activeSegment.segmentNumber} Evidence & Landmarks`,
      subtitle: `${activeSegment.startKm.toFixed(2)}–${activeSegment.endKm.toFixed(2)} km · ${activeSegment.roadContext}`,
      render: () => (
        <div className="space-y-4 tabular-nums">
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-b border-[#E3A7AF]/60 pb-4">
            <div>
              <div className="text-[11px] text-[#9A687A]">Screening Decision</div>
              <div className="mt-0.5 font-semibold" style={{ color: dec.color }}>
                {dec.label}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9A687A]">Evidence Completeness</div>
              <div className="mt-0.5 font-mono font-bold text-[#452637]">
                {activeSegment.evidenceCompletenessPct}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9A687A]">Operating Speed</div>
              <div className="mt-0.5 font-mono font-bold text-[#452637]">
                {activeSegment.operatingSpeedKmh !== null
                  ? `${activeSegment.operatingSpeedKmh} km/h`
                  : 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9A687A]">Preliminary Benchmark</div>
              <div className="mt-0.5 font-mono font-bold text-[#0E7A56]">
                {activeSegment.preliminaryBenchmarkKmh !== null
                  ? `${activeSegment.preliminaryBenchmarkKmh} km/h`
                  : 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9A687A]">Recorded Posted Limit</div>
              <div className="mt-0.5 font-mono font-bold text-[#452637]">
                {activeSegment.recordedPostedLimitKmh !== null
                  ? `${activeSegment.recordedPostedLimitKmh} km/h`
                  : 'Unknown (Verify in field)'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9A687A]">Priority / VRU / Highway Risk</div>
              <div className="mt-0.5 font-mono font-bold text-[#452637]">
                {activeSegment.priorityScore ?? '—'} / {activeSegment.vruRisk ?? '—'} /{' '}
                {activeSegment.openHighwayRisk ?? '—'}
              </div>
            </div>
          </div>

          <div>
            <div className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#B83F59]">
              Recorded Nearby Landmarks ({activeSegment.nearbyLandmarks?.length || 0})
            </div>
            {activeSegment.nearbyLandmarks?.length > 0 ? (
              <ul className="mt-2 divide-y divide-[#E3A7AF]/45">
                {activeSegment.nearbyLandmarks.map((lm, i) => (
                  <li key={i} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="font-medium text-[#452637]">{lm.label}</span>
                    <span className="text-[11px] capitalize text-[#9A687A]">{lm.type}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-[#6E4458]">
                No schools, hospitals, crossings, or junctions recorded on this segment.
              </p>
            )}
          </div>

          <div className="pt-1">
            <LocateMapButton
              onClick={() => locateOnMap(activeSegment.id)}
              label={`Locate Seg ${activeSegment.segmentNumber} on Map`}
            />
          </div>
        </div>
      ),
    });
  };

  const openPriorityQueueSheet = () => {
    openDetailPanel({
      id: 'planner-priority-queue',
      wide: true,
      kicker: `${strategyData.corridor.code} · Screening Queue`,
      title: `Priority & Verify-First Segments (${strategyData.prioritySegments.length})`,
      subtitle: 'Select any segment to load it into the miniature road studio and focus the corridor map',
      render: () => (
        <div className="divide-y divide-[#E3A7AF]/55 tabular-nums">
          {strategyData.prioritySegments.map((seg) => {
            const dec = DECISION_META[seg.decision];
            const segDraftCount = corridorDrafts.filter((d) => d.segmentId === seg.id).length;
            const isCurrent = activeSegment?.id === seg.id;
            return (
              <div
                key={seg.id}
                className={`flex items-center justify-between gap-3 py-2.5 ${
                  isCurrent ? 'bg-[#FFF5F2] -mx-2 px-2 rounded-lg' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setStrategySelectedSegment(seg.id, { focusMap: true });
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer group"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-sign text-xs font-bold text-[#452637] group-hover:text-[#B83F59]">
                      SEG {seg.segmentNumber}
                    </span>
                    <span className="font-mono text-[11px] text-[#6E4458]">
                      {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                    </span>
                    <span className="text-[11px] font-semibold" style={{ color: dec?.color }}>
                      {dec?.shortLabel}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[#6E4458]">
                    {seg.roadContext} · Op {seg.operatingSpeedKmh ?? '—'} / Bench{' '}
                    {seg.preliminaryBenchmarkKmh ?? '—'} km/h
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {segDraftCount > 0 && (
                    <span className="font-mono text-[11px] font-bold text-[#B83F59]">
                      {segDraftCount} drafted
                    </span>
                  )}
                  <LocateMapButton
                    compact
                    label="Locate"
                    onClick={() => locateOnMap(seg.id)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ),
    });
  };

  if (!activeSegment) {
    return (
      <div className="py-12 text-center text-xs text-[#6E4458]">
        No corridor segments are available for planning.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Unboxed Segment Selector & Read-Only Engineering Baseline Bar */}
      <section className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E3A7AF]/65 pb-4">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <SegmentNavArrows
            onPrev={() => handleStepSegment(-1)}
            onNext={() => handleStepSegment(1)}
            disablePrev={activeSegmentIndex <= 0}
            disableNext={activeSegmentIndex >= strategyData.segments.length - 1}
          />
          <select
            aria-label="Select road segment for intervention planning"
            value={activeSegment.id}
            onChange={(e) => setStrategySelectedSegment(e.target.value, { focusMap: true })}
            className="st-focus-ring max-w-[360px] rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] px-3 py-1.5 text-xs font-semibold text-[#452637] cursor-pointer tabular-nums"
          >
            {strategyData.segments.map((s) => (
              <option key={s.id} value={s.id}>
                Seg {s.segmentNumber} · {s.startKm.toFixed(2)}–{s.endKm.toFixed(2)} km ·{' '}
                {s.roadContext} ({DECISION_META[s.decision]?.shortLabel})
              </option>
            ))}
          </select>

          <div className="hidden lg:flex items-center gap-3 pl-2 text-xs tabular-nums text-[#6E4458]">
            <span>
              Op{' '}
              <strong className="font-mono text-[#452637]">
                {activeSegment.operatingSpeedKmh ?? '—'}
              </strong>{' '}
              / Bench{' '}
              <strong className="font-mono text-[#0E7A56]">
                {activeSegment.preliminaryBenchmarkKmh ?? '—'} km/h
              </strong>
            </span>
            <span className="text-[#E3A7AF]" aria-hidden="true">·</span>
            <span>
              Posted{' '}
              <strong className="font-mono text-[#452637]">
                {activeSegment.recordedPostedLimitKmh !== null
                  ? `${activeSegment.recordedPostedLimitKmh} km/h`
                  : 'Unknown'}
              </strong>
            </span>
            <span className="text-[#E3A7AF]" aria-hidden="true">·</span>
            <span>
              Evidence{' '}
              <strong className="font-mono text-[#B83F59]">
                {activeSegment.evidenceCompletenessPct}%
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LocateMapButton
            compact
            label="Locate on Map"
            onClick={() => locateOnMap(activeSegment.id)}
          />
          <RunSimulationButton
            variant="secondary"
            label="Test in Simulator"
            onClick={() => {
              initStrategyScenarioForSegment(activeSegment);
              setStrategyTab('simulator');
            }}
          />
        </div>
      </section>

      {/* 2. Dominant Centerpiece: Interactive Miniature Road Engineering Studio */}
      <section className="space-y-3">
        <StrategyRoadScene
          mode="planner"
          segment={activeSegment}
          corridorCode={strategyData.corridor.code}
          draftedConcepts={selectedSegmentDrafts}
          previewConceptId={activePreviewConceptId}
          onSelectPlacedConcept={(cid) => setStrategyActivePreviewConcept(cid)}
        />

        {/* Placed / Drafted Measures Rail directly beneath Road Scene */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3A7AF]/55 pb-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#6E4458]">
              ON SEG {activeSegment.segmentNumber}:
            </span>
            {selectedSegmentDrafts.length === 0 ? (
              <span className="text-[#9A687A]">
                No treatments installed yet — select an engineering object below to preview &amp; install
              </span>
            ) : (
              <AnimatePresence initial={false}>
                {selectedSegmentDrafts.map((item) => (
                  <motion.div
                    key={item.draftId}
                    layout={!reducedMotion}
                    initial={reducedMotion ? false : { opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] pl-2 pr-1.5 py-1 shadow-2xs"
                  >
                    <TreatmentObjectGlyph
                      conceptId={item.conceptId}
                      categoryId={item.categoryId}
                      size={20}
                    />
                    <span className="font-semibold text-[#452637]">{item.title}</span>
                    <span className="font-mono text-[10.5px] tabular-nums text-[#6E4458]">
                      {formatINRCompact(item.indicativeCostINR, 'Unpriced')}
                    </span>
                    <RemoveInterventionButton
                      onClick={() => removeStrategyDraftIntervention(item.draftId)}
                      ariaLabel={`Remove ${item.title} from Segment ${activeSegment.segmentNumber}`}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={draftUndoStack.length === 0}
              onClick={undoStrategyDraft}
              className="st-focus-ring inline-flex items-center gap-1 rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] px-2.5 py-1 text-[11px] font-semibold text-[#6E4458] hover:border-[#B83F59] hover:text-[#452637] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>
            {corridorDrafts.length > 0 && (
              <button
                type="button"
                onClick={() => clearStrategyDraftsForCorridor(strategyData.corridor.id)}
                className="st-focus-ring inline-flex items-center gap-1 rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] px-2.5 py-1 text-[11px] font-semibold text-[#6E4458] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Clear All ({corridorDrafts.length})</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 3. Unboxed Physical Engineering Treatment Toolkit */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#452637]">
              Road Safety Treatment Toolkit
            </h2>
            <p className="text-xs text-[#6E4458]">
              Select any physical measure to preview its placement on Segment{' '}
              {activeSegment.segmentNumber}, inspect site constraints, and install into your draft
              plan.
            </p>
          </div>

          {/* Clean Category Underline Tabs */}
          <div className="flex flex-wrap items-center gap-1 border-b border-[#E3A7AF]/65">
            {INTERVENTION_CATEGORIES.map((cat) => {
              const active = cat.id === activeCatId;
              const catCount = corridorDrafts.filter((d) => d.categoryId === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCatId(cat.id)}
                  className={`st-focus-ring relative px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'text-[#B83F59]' : 'text-[#6E4458] hover:text-[#452637]'
                  }`}
                >
                  <span>{cat.label}</span>
                  {catCount > 0 && (
                    <span className="ml-1 font-mono text-[10.5px] tabular-nums text-[#B83F59]">
                      ({catCount})
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-2 right-2 h-[2px] rounded-full bg-[#B83F59]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Miniature Illustrated Engineering Objects Strip */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {activeCategory.concepts.map((concept) => {
            const isPreviewing = activePreviewConceptId === concept.id;
            const isDraftedHere = selectedSegmentDrafts.some((d) => d.conceptId === concept.id);
            return (
              <button
                key={concept.id}
                type="button"
                onClick={() =>
                  setStrategyActivePreviewConcept(isPreviewing ? null : concept.id)
                }
                className={`st-focus-ring group flex items-start gap-3 rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                  isPreviewing
                    ? 'border-[#452637] bg-[#FFF5F2] shadow-[0_8px_20px_rgba(69,38,55,0.1)]'
                    : isDraftedHere
                      ? 'border-[#B83F59]/60 bg-[#FFFDFB]'
                      : 'border-[#E3A7AF]/75 bg-[#FFFDFB] hover:border-[#B83F59]'
                }`}
              >
                <div className="shrink-0 pt-0.5 transition-transform duration-200 group-hover:-translate-y-0.5">
                  <TreatmentObjectGlyph
                    conceptId={concept.id}
                    categoryId={activeCategory.id}
                    size={34}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-xs font-semibold leading-snug text-[#452637]">
                      {concept.title}
                    </span>
                    {isDraftedHere && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#B83F59]" aria-label="Installed" />
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#6E4458]">
                    {concept.summary}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Focused Unboxed Installation Workbench (appears cleanly when a treatment is selected) */}
        <AnimatePresence initial={false}>
          {previewConcept && (
            <motion.div
              key={previewConcept.id}
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.22 }}
              className="rounded-2xl border border-[#E3A7AF] bg-[#FFFDFB] p-4 shadow-[0_10px_28px_rgba(69,38,55,0.06)]"
            >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
                <div className="lg:col-span-5 space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <TreatmentObjectGlyph
                      conceptId={previewConcept.id}
                      categoryId={previewConcept.categoryId}
                      size={30}
                    />
                    <div>
                      <div className="text-[10.5px] font-semibold text-[#B83F59]">
                        {previewConcept.categoryLabel} · Segment {activeSegment.segmentNumber}
                      </div>
                      <h3 className="font-serif text-base font-semibold text-[#452637]">
                        {previewConcept.title}
                      </h3>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-[#6E4458]">
                    {previewConcept.verificationHint}
                  </p>
                  {screeningNotes.length > 0 && (
                    <div className="mt-1.5 space-y-1 rounded-xl border border-[#E8C47C] bg-[#FFF7E6] px-3 py-2 text-[11px] text-[#92400E]">
                      {screeningNotes.map((note, idx) => (
                        <div key={idx} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{note}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-medium text-[#6E4458]">
                    Indicative cost (₹ INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={costInput}
                    onChange={(e) => {
                      setCostInput(e.target.value);
                      setCostError('');
                    }}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 text-xs font-semibold text-[#452637] placeholder:text-[#9A687A] focus:border-[#B83F59] focus:outline-none tabular-nums"
                  />
                  {costError && (
                    <div className="mt-1 text-[10.5px] text-[#D12E47]">{costError}</div>
                  )}
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-medium text-[#6E4458]">
                    Field note (optional)
                  </label>
                  <input
                    type="text"
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="e.g. Confirm sightline before post"
                    className="mt-1 w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 text-xs text-[#452637] placeholder:text-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                  />
                </div>

                <div className="lg:col-span-2 flex items-center justify-end gap-2">
                  {existingDraftForPreview ? (
                    <RemoveInterventionButton
                      label="Remove"
                      onClick={() =>
                        removeStrategyDraftIntervention(existingDraftForPreview.draftId)
                      }
                    />
                  ) : (
                    <AddInterventionButton
                      onClick={handleAddDraft}
                      label="Install"
                    />
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* 4. Bottom Hanging Highway-Signboard Detail Rail (Zero inline clutter) */}
      <section className="border-t border-[#E3A7AF]/65 pt-0">
        <div className="flex flex-wrap items-start gap-2.5">
          <HangingDetailTab
            label="Treatment Specifications"
            value={previewConcept ? 'Selected' : '24 options'}
            active={detailPanel?.id === 'planner-specs'}
            onClick={openSpecsSheet}
          />
          <HangingDetailTab
            label="Segment Evidence & Landmarks"
            value={`${activeSegment.evidenceCompletenessPct}%`}
            active={detailPanel?.id === 'planner-evidence'}
            onClick={openEvidenceSheet}
          />
          <HangingDetailTab
            label="Corridor Priority Queue"
            value={`${strategyData.prioritySegments.length} segs`}
            active={detailPanel?.id === 'planner-priority-queue'}
            onClick={openPriorityQueueSheet}
          />
        </div>
      </section>
    </div>
  );
}
