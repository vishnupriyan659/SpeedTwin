import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Trash2,
  Undo2,
  X,
  AlertTriangle,
  Info,
  Sliders,
  MapPin,
  Check,
  RotateCcw,
} from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  INTERVENTION_CATEGORIES,
  INTERVENTION_CATEGORY_MAP,
  CONCEPT_BY_ID,
  formatINR,
  getConceptScreeningNotes,
  validateIndicativeCostINR,
} from '../../../adapters/strategyAdapter.js';
import { MOTION_DURATION, MOTION_EASE } from '../../../motion/motionTokens.js';
import { AnimatedNumber, useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import StrategyCorridorMap from '../StrategyCorridorMap.jsx';
import CategoryIcon from '../CategoryIcon.jsx';

export default function InterventionPlannerSection({ strategyData, corridorDrafts }) {
  const reducedMotion = useReducedMotionPref();
  const [expandedCatId, setExpandedCatId] = useState('SPEED_MANAGEMENT');
  const [costInput, setCostInput] = useState('');
  const [costError, setCostError] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [mobilePane, setMobilePane] = useState('map'); // 'map' | 'catalogue' | 'inspector'

  const selectedSegmentId = useAppStore((s) => s.strategy.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.strategy.hoveredSegmentId);
  const activePreviewConceptId = useAppStore((s) => s.strategy.activePreviewConceptId);
  const catalogueCollapsed = useAppStore((s) => s.strategy.catalogueCollapsed);
  const draftUndoStack = useAppStore((s) => s.strategy.draftUndoStack);

  const setStrategySelectedSegment = useAppStore((s) => s.setStrategySelectedSegment);
  const clearStrategySelection = useAppStore((s) => s.clearStrategySelection);
  const setStrategyHoveredSegment = useAppStore((s) => s.setStrategyHoveredSegment);
  const setStrategyActivePreviewConcept = useAppStore((s) => s.setStrategyActivePreviewConcept);
  const toggleStrategyCatalogueCollapsed = useAppStore((s) => s.toggleStrategyCatalogueCollapsed);
  const addStrategyDraftIntervention = useAppStore((s) => s.addStrategyDraftIntervention);
  const removeStrategyDraftIntervention = useAppStore((s) => s.removeStrategyDraftIntervention);
  const undoStrategyDraft = useAppStore((s) => s.undoStrategyDraft);
  const clearStrategyDraftsForCorridor = useAppStore((s) => s.clearStrategyDraftsForCorridor);
  const initStrategyScenarioForSegment = useAppStore((s) => s.initStrategyScenarioForSegment);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);

  const selectedSegment = useMemo(
    () => strategyData.segments.find((s) => s.id === selectedSegmentId) || null,
    [strategyData.segments, selectedSegmentId]
  );

  const selectedSegmentDrafts = useMemo(
    () => corridorDrafts.filter((d) => d.segmentId === selectedSegmentId),
    [corridorDrafts, selectedSegmentId]
  );

  const previewConcept = activePreviewConceptId ? CONCEPT_BY_ID[activePreviewConceptId] : null;
  const screeningNotes = useMemo(
    () =>
      selectedSegment && previewConcept
        ? getConceptScreeningNotes(selectedSegment, previewConcept.id)
        : [],
    [selectedSegment, previewConcept]
  );

  const alreadyDrafted = Boolean(
    selectedSegment &&
      previewConcept &&
      selectedSegmentDrafts.some((d) => d.conceptId === previewConcept.id)
  );

  const handleAddDraft = () => {
    if (!selectedSegment || !previewConcept) return;
    const costCheck = validateIndicativeCostINR(costInput);
    if (!costCheck.valid) {
      setCostError(costCheck.error);
      return;
    }
    setCostError('');
    addStrategyDraftIntervention({
      segment: selectedSegment,
      conceptId: previewConcept.id,
      indicativeCostINR: costCheck.value,
      notes: notesInput,
    });
    setCostInput('');
    setNotesInput('');
  };

  const renderCataloguePanel = () => (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#393A3D] bg-[#2B2C2F]">
      <div className="flex items-center justify-between gap-2 border-b border-[#393A3D] px-3.5 py-2.5">
        <div className="min-w-0">
          <h3 className="font-display text-xs font-bold text-[#F5F5F3]">
            Intervention Catalogue
          </h3>
          <p className="text-[11px] text-[#A1A5AC]">
            General rural road safety concepts
          </p>
        </div>
        <button
          type="button"
          onClick={toggleStrategyCatalogueCollapsed}
          aria-label="Collapse intervention catalogue"
          title="Collapse catalogue"
          className="hidden lg:flex st-interactive st-focus-ring h-7 w-7 items-center justify-center rounded-lg text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      <div className="border-b border-[#393A3D] bg-[#232426] px-3.5 py-2 text-[10.5px] leading-relaxed text-[#B8BBC0]">
        Concepts below are general planning options—not approved or guaranteed compatible on every
        segment. Select a map segment, then preview a measure.
      </div>

      <div className="flex-1 overflow-y-auto st-scroll p-2.5 space-y-2">
        {INTERVENTION_CATEGORIES.map((cat, idx) => {
          const isOpen = expandedCatId === cat.id;
          const catDraftCount = corridorDrafts.filter((d) => d.categoryId === cat.id).length;
          return (
            <motion.div
              key={cat.id}
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.24, delay: idx * 0.04, ease: MOTION_EASE.out }
              }
              className="overflow-hidden rounded-xl border border-[#393A3D] bg-[#232426]"
            >
              <button
                type="button"
                onClick={() => setExpandedCatId(isOpen ? null : cat.id)}
                className="st-focus-ring flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left cursor-pointer hover:bg-[#323336]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border"
                    style={{
                      backgroundColor: cat.softBg,
                      borderColor: cat.borderColor,
                      color: cat.color,
                    }}
                  >
                    <CategoryIcon categoryId={cat.id} className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate font-display text-xs font-bold text-[#F5F5F3]">
                    {cat.label}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {catDraftCount > 0 && (
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#151A0E]" style={{ backgroundColor: cat.color }}>
                      {catDraftCount}
                    </span>
                  )}
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[#A1A5AC] transition-transform duration-200 ${
                      isOpen ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </span>
              </button>

              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={reducedMotion ? false : { height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { duration: MOTION_DURATION.popover, ease: MOTION_EASE.gentle }
                    }
                    className="overflow-hidden border-t border-[#393A3D]"
                  >
                    <div className="p-2 space-y-1">
                      {cat.concepts.map((concept) => {
                        const isPreviewing = activePreviewConceptId === concept.id;
                        const isOnSelectedSeg = selectedSegmentDrafts.some(
                          (d) => d.conceptId === concept.id
                        );
                        return (
                          <button
                            key={concept.id}
                            type="button"
                            onClick={() => {
                              setStrategyActivePreviewConcept(isPreviewing ? null : concept.id);
                              if (!selectedSegment && strategyData.prioritySegments[0]) {
                                setStrategySelectedSegment(strategyData.prioritySegments[0].id, {
                                  focusMap: true,
                                });
                              }
                              setMobilePane('inspector');
                            }}
                            className={`st-interactive st-focus-ring flex w-full flex-col gap-0.5 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isPreviewing
                                ? 'border-[#C2F75B]/55 bg-[#303925]'
                                : 'border-transparent hover:border-[#484A4E] hover:bg-[#323336]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11.5px] font-semibold text-[#F5F5F3]">
                                {concept.title}
                              </span>
                              {isOnSelectedSeg && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#C2F75B]">
                                  <Check className="h-3 w-3" />
                                  Drafted
                                </span>
                              )}
                            </div>
                            <p className="text-[10.5px] leading-snug text-[#A1A5AC]">
                              {concept.summary}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </div>
    </div>
  );

  const renderInspectorPanel = () => (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#393A3D] bg-[#2B2C2F]">
      {/* Inspector Header + Undo / Clear Draft Controls */}
      <div className="flex items-center justify-between gap-2 border-b border-[#393A3D] px-3.5 py-2.5">
        <div className="min-w-0">
          <h3 className="font-display text-xs font-bold text-[#F5F5F3] truncate">
            {selectedSegment ? `Segment ${selectedSegment.segmentNumber} Inspector` : 'Priority Segments'}
          </h3>
          <p className="text-[10px] text-[#A1A5AC] tabular-nums">
            <AnimatedNumber value={corridorDrafts.length} duration={360} /> manual draft
            {corridorDrafts.length === 1 ? '' : 's'} on {strategyData.corridor.code}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={draftUndoStack.length === 0}
            onClick={undoStrategyDraft}
            title="Undo last draft change"
            aria-label="Undo last draft change"
            className="st-interactive st-focus-ring flex h-7 w-7 items-center justify-center rounded-lg border border-[#484A4E] bg-[#232426] text-[#E3E4E5] hover:border-[#C2F75B]/50 hover:text-[#C2F75B] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          {corridorDrafts.length > 0 && (
            <button
              type="button"
              onClick={() => clearStrategyDraftsForCorridor(strategyData.corridor.id)}
              title="Clear corridor drafts"
              className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg border border-[#484A4E] bg-[#232426] px-2 py-1 text-[10.5px] font-medium text-[#B8BBC0] hover:border-[#FF5267]/50 hover:text-[#FFA3AE] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
          {selectedSegment && (
            <button
              type="button"
              onClick={clearStrategySelection}
              aria-label="Clear selected segment"
              className="st-interactive st-focus-ring flex h-7 w-7 items-center justify-center rounded-lg text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto st-scroll p-3.5 text-xs">
        <AnimatePresence mode="wait" initial={false}>
          {!selectedSegment ? (
            <motion.div
              key="priority-list"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.32, ease: MOTION_EASE.gentle }
              }
              className="space-y-3"
            >
              <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3 text-[11px] leading-relaxed text-[#B8BBC0]">
                Select any road segment on the map or choose a priority segment below to inspect
                existing assessment evidence and draft rural safety interventions.
              </div>
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A5AC]">
                  Priority & Verify-First Locations ({strategyData.prioritySegments.length})
                </div>
                {strategyData.prioritySegments.slice(0, 12).map((seg) => {
                  const meta = DECISION_META[seg.decision];
                  const segDraftCount = corridorDrafts.filter((d) => d.segmentId === seg.id).length;
                  const isHov = hoveredSegmentId === seg.id;
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      onMouseEnter={() => setStrategyHoveredSegment(seg.id)}
                      onMouseLeave={() => setStrategyHoveredSegment(null)}
                      onClick={() => setStrategySelectedSegment(seg.id, { focusMap: true })}
                      className={`st-interactive flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left cursor-pointer tabular-nums ${
                        isHov
                          ? 'border-[#C2F75B]/55 bg-[#323336]'
                          : 'border-[#393A3D] bg-[#232426] hover:border-[#484A4E]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-bold text-[#F5F5F3]">
                            Segment {seg.segmentNumber}
                          </span>
                          <span className="text-[10px] text-[#A1A5AC]">
                            {seg.startKm.toFixed(2)} km
                          </span>
                        </div>
                        <div className="truncate text-[10.5px] text-[#B8BBC0]">{seg.roadContext}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {segDraftCount > 0 && (
                          <span className="rounded bg-[#1E2A32] px-1.5 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                            {segDraftCount} draft
                          </span>
                        )}
                        <span className="text-[10px] font-semibold" style={{ color: meta?.color }}>
                          {meta?.shortLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={selectedSegment.id}
              initial={reducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.34, ease: MOTION_EASE.gentle }
              }
              className="space-y-4"
            >
            {/* Existing Read-Only Assessment Evidence (Never Mutated by Drafts) */}
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A5AC]">
                    Existing Assessment (Read-Only)
                  </div>
                  <div className="mt-0.5 font-display text-base font-extrabold text-[#F5F5F3] tabular-nums">
                    Segment {selectedSegment.segmentNumber} · {selectedSegment.startKm.toFixed(2)}–
                    {selectedSegment.endKm.toFixed(2)} km
                  </div>
                  <div className="text-[11px] text-[#B8BBC0]">{selectedSegment.roadContext}</div>
                </div>
                <span
                  className="shrink-0 text-[11px] font-semibold"
                  style={{ color: DECISION_META[selectedSegment.decision]?.color }}
                >
                  {DECISION_META[selectedSegment.decision]?.label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#393A3D] bg-[#232426] p-2.5 text-[11px] tabular-nums">
                <div>
                  <div className="text-[10px] text-[#A1A5AC]">Operating / Bench</div>
                  <div className="font-display font-bold text-[#F5F5F3]">
                    <span className="text-[#38BDF8]">
                      {selectedSegment.operatingSpeedKmh !== null
                        ? `${selectedSegment.operatingSpeedKmh}`
                        : '—'}
                    </span>
                    {' / '}
                    <span className="text-[#32D296]">
                      {selectedSegment.preliminaryBenchmarkKmh !== null
                        ? `${selectedSegment.preliminaryBenchmarkKmh} km/h`
                        : '—'}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#A1A5AC]">Posted limit</div>
                  <div className="font-display font-bold text-[#E3E4E5]">
                    {selectedSegment.recordedPostedLimitKmh !== null
                      ? `${selectedSegment.recordedPostedLimitKmh} km/h`
                      : 'Unknown'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#A1A5AC]">Risk Score / VRU</div>
                  <div className="font-display font-bold text-[#F5F5F3]">
                    {selectedSegment.priorityScore ?? 'Unavail.'} / {selectedSegment.vruRisk ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#A1A5AC]">Evidence Base</div>
                  <div className="font-display font-bold text-[#C2F75B]">
                    {selectedSegment.evidenceCompletenessPct}%
                  </div>
                </div>
              </div>

              {selectedSegment.nearbyLandmarks?.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#B8BBC0]">
                  <MapPin className="h-3 w-3 text-[#C2F75B] shrink-0" />
                  <span>
                    Nearby: {selectedSegment.nearbyLandmarks.map((l) => l.label).slice(0, 3).join(', ')}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  initStrategyScenarioForSegment(selectedSegment);
                  setStrategyTab('simulator');
                }}
                className="st-interactive st-focus-ring flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#484A4E] bg-[#232426] px-3 py-1.5 text-[11px] font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/50 hover:text-[#C2F75B] cursor-pointer"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Configure What-If Scenario for Seg {selectedSegment.segmentNumber}</span>
              </button>
            </div>

            {/* Active Concept Draft Composer */}
            <div className="border-t border-[#393A3D] pt-3.5 space-y-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A5AC]">
                Draft Proposed Intervention
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {!previewConcept ? (
                  <motion.div
                    key="no-preview"
                    initial={reducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
                    className="rounded-xl border border-dashed border-[#484A4E] bg-[#232426] p-3 text-[11px] text-[#B8BBC0]"
                  >
                    Pick any measure from the left Intervention Catalogue to preview its dashed
                    overlay on Segment {selectedSegment.segmentNumber} and add it to your draft plan.
                  </motion.div>
                ) : (
                  <motion.div
                    key={previewConcept.id}
                    initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.99 }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { duration: 0.28, ease: MOTION_EASE.gentle }
                    }
                    className="rounded-xl border border-[#484A4E] bg-[#232426] p-3 space-y-2.5"
                  >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          backgroundColor: INTERVENTION_CATEGORY_MAP[previewConcept.categoryId]?.softBg,
                          color: previewConcept.categoryColor,
                        }}
                      >
                        <CategoryIcon categoryId={previewConcept.categoryId} className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-display text-xs font-bold text-[#F5F5F3]">
                          {previewConcept.title}
                        </div>
                        <div className="text-[10px] text-[#A1A5AC]">
                          {previewConcept.categoryLabel} · General concept
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStrategyActivePreviewConcept(null)}
                      className="text-[#A1A5AC] hover:text-[#F5F5F3] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="text-[11px] leading-relaxed text-[#B8BBC0]">
                    {previewConcept.verificationHint}
                  </p>

                  {screeningNotes.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-[#FFB547]/40 bg-[#2E281C] p-2 text-[10.5px] text-[#FFE2B3]">
                      {screeningNotes.map((note, idx) => (
                        <div key={idx} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#FFB547]" />
                          <span>{note}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Optional Indicative Cost Assumption Input */}
                  <div>
                    <label className="block text-[10.5px] font-medium text-[#B8BBC0]">
                      Indicative cost assumption (₹ INR · optional)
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
                      placeholder="Leave blank if unpriced"
                      className="mt-1 w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1.5 text-xs text-[#F5F5F3] placeholder:text-[#797D84] focus:border-[#C2F75B] focus:outline-none tabular-nums"
                    />
                    {costError && (
                      <div className="mt-1 text-[10.5px] text-[#FFA3AE]">{costError}</div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-medium text-[#B8BBC0]">
                      Engineering note (optional)
                    </label>
                    <input
                      type="text"
                      value={notesInput}
                      onChange={(e) => setNotesInput(e.target.value)}
                      placeholder="e.g. Confirm school gate sightline"
                      className="mt-1 w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1.5 text-xs text-[#F5F5F3] placeholder:text-[#797D84] focus:border-[#C2F75B] focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={alreadyDrafted}
                    onClick={handleAddDraft}
                    className="st-interactive st-focus-ring flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#C2F75B] px-3 py-2 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>
                      {alreadyDrafted ? 'Already in Draft for this Segment' : 'Add to Draft'}
                    </span>
                  </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Drafted Measures on Selected Segment */}
            <div className="border-t border-[#393A3D] pt-3.5 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#A1A5AC]">
                <span>Drafted on Segment {selectedSegment.segmentNumber}</span>
                <span className="tabular-nums">{selectedSegmentDrafts.length}</span>
              </div>

              {selectedSegmentDrafts.length === 0 ? (
                <div className="text-[11px] text-[#A1A5AC]">
                  No interventions drafted on this segment yet.
                </div>
              ) : (
                <div className="space-y-1.5">
                  <AnimatePresence initial={false}>
                    {selectedSegmentDrafts.map((item) => {
                      const cat = INTERVENTION_CATEGORY_MAP[item.categoryId];
                      return (
                        <motion.div
                          key={item.draftId}
                          layout={!reducedMotion}
                          initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 14, scale: 0.96 }}
                          transition={
                            reducedMotion
                              ? { duration: 0 }
                              : { duration: 0.26, ease: MOTION_EASE.gentle }
                          }
                          className="flex items-start justify-between gap-2 rounded-xl border border-[#393A3D] bg-[#232426] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span style={{ color: cat?.color }}>
                                <CategoryIcon categoryId={item.categoryId} className="h-3.5 w-3.5" />
                              </span>
                              <span className="font-semibold text-[#F5F5F3] truncate">
                                {item.title}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10.5px] text-[#B8BBC0] tabular-nums">
                              {formatINR(item.indicativeCostINR, 'Cost assumption unpriced')}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeStrategyDraftIntervention(item.draftId)}
                            aria-label={`Remove ${item.title}`}
                            className="st-interactive text-[#A1A5AC] hover:text-[#FFA3AE] cursor-pointer p-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer Note */}
      <div className="border-t border-[#393A3D] bg-[#232426] px-3.5 py-2 text-[10.5px] text-[#A1A5AC] flex items-center gap-1.5">
        <Info className="h-3 w-3 text-[#C2F75B] shrink-0" />
        <span>
          Preliminary planning options require site geometry verification before design approval.
        </span>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-3 lg:h-[calc(100dvh-212px)] lg:min-h-[560px]">
      {/* Mobile Sub-Pane Switcher (No compressed desktop squeeze) */}
      <div className="flex items-center gap-1 rounded-xl border border-[#393A3D] bg-[#232426] p-1 lg:hidden">
        {[
          { id: 'map', label: 'Corridor Map' },
          { id: 'catalogue', label: 'Catalogue (5)' },
          { id: 'inspector', label: `Inspector (${corridorDrafts.length})` },
        ].map((pane) => (
          <button
            key={pane.id}
            type="button"
            onClick={() => setMobilePane(pane.id)}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
              mobilePane === pane.id
                ? 'bg-[#303925] text-[#C2F75B]'
                : 'text-[#B8BBC0] hover:text-[#F5F5F3]'
            }`}
          >
            {pane.label}
          </button>
        ))}
      </div>

      {/* Desktop 3-Pane Cohesive Geospatial Workspace / Mobile Active Pane */}
      <div className="flex flex-1 min-h-0 gap-3">
        {/* Left: Collapsible Catalogue */}
        <div
          className={`${
            mobilePane === 'catalogue' ? 'block w-full' : 'hidden'
          } lg:block shrink-0 transition-all duration-200 ${
            catalogueCollapsed ? 'lg:w-[48px]' : 'lg:w-[276px] xl:w-[296px]'
          }`}
        >
          {catalogueCollapsed ? (
            <div className="hidden lg:flex h-full flex-col items-center rounded-2xl border border-[#393A3D] bg-[#2B2C2F] py-3 gap-3">
              <button
                type="button"
                onClick={toggleStrategyCatalogueCollapsed}
                aria-label="Expand intervention catalogue"
                title="Expand intervention catalogue"
                className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-[#C2F75B] hover:bg-[#393A3D] cursor-pointer"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
              <div className="flex flex-col gap-2">
                {INTERVENTION_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    title={cat.label}
                    onClick={() => {
                      setExpandedCatId(cat.id);
                      toggleStrategyCatalogueCollapsed();
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#393A3D] hover:border-[#484A4E] cursor-pointer"
                    style={{ color: cat.color, backgroundColor: cat.softBg }}
                  >
                    <CategoryIcon categoryId={cat.id} className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            renderCataloguePanel()
          )}
        </div>

        {/* Centre: Large Interactive Geospatial Map */}
        <div
          className={`${
            mobilePane === 'map' ? 'block w-full' : 'hidden'
          } lg:block flex-1 min-w-0`}
        >
          <StrategyCorridorMap
            strategyData={strategyData}
            corridorDrafts={corridorDrafts}
            heightClass="h-[460px] lg:h-full"
            title="Rural Road Intervention Planning Map"
          />
        </div>

        {/* Right: Contextual Segment & Intervention Inspector */}
        <div
          className={`${
            mobilePane === 'inspector' ? 'block w-full' : 'hidden'
          } lg:block lg:w-[324px] xl:w-[348px] shrink-0`}
        >
          {renderInspectorPanel()}
        </div>
      </div>
    </div>
  );
}
