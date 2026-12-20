import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  MapPin,
  AlertTriangle,
  ClipboardList,
  Info,
  Trash2,
  CheckCircle2,
  Lock,
  Snowflake,
  FileCheck2,
} from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  DRAFT_PLANNING_STATUSES,
  INTERVENTION_CATEGORIES,
  INTERVENTION_CATEGORY_MAP,
  computeManualDraftBudgetSummary,
  formatINR,
  formatINRCompact,
} from '../../../adapters/strategyAdapter.js';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import { isBackendConfigured, isValidMongoObjectId, speedtwinApi } from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import CategoryIcon from '../CategoryIcon.jsx';

const IMPLEMENTATION_STATUSES = [
  { id: 'NOT_STARTED', label: 'Not started' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'VERIFIED', label: 'Field verified' },
];

export default function ImplementationPlanSection({ strategyData, corridorDrafts }) {
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortField, setSortField] = useState('startKm');
  const [sortDir, setSortDir] = useState('asc');
  const [trackerNotice, setTrackerNotice] = useState(null);

  const backendLive = isBackendConfigured();
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const budgetINR = useAppStore((s) => s.strategy.budget.budgetINR);
  const updateStrategyDraftItem = useAppStore((s) => s.updateStrategyDraftItem);
  const removeStrategyDraftIntervention = useAppStore((s) => s.removeStrategyDraftIntervention);
  const focusStrategyMapSegment = useAppStore((s) => s.focusStrategyMapSegment);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);

  const canApprove =
    auth.isAuthenticated &&
    ['engineer', 'reviewer', 'authority_reviewer', 'admin'].includes(String(auth.user?.role || '').toLowerCase());

  const manualSummary = useMemo(
    () => computeManualDraftBudgetSummary(corridorDrafts, budgetINR),
    [corridorDrafts, budgetINR]
  );

  const totalActualCostINR = useMemo(
    () =>
      corridorDrafts.reduce(
        (acc, item) => acc + (typeof item.actualCostINR === 'number' ? item.actualCostINR : 0),
        0
      ),
    [corridorDrafts]
  );

  const filteredAndSorted = useMemo(() => {
    const filtered = corridorDrafts.filter((item) => {
      if (categoryFilter !== 'ALL' && item.categoryId !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      return true;
    });
    filtered.sort((a, b) => {
      const va = a[sortField];
      const vb = b[sortField];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      return sortDir === 'asc' ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
    return filtered;
  }, [corridorDrafts, categoryFilter, statusFilter, sortField, sortDir]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const handleTrackerPatch = async (item, patch, label) => {
    if (backendLive && item.backendTrackerId && isValidMongoObjectId(item.backendTrackerId)) {
      const statusMap = {
        APPROVED: 'APPROVED',
        REJECTED: 'REJECTED',
        IN_PROGRESS: 'UNDER_CONSTRUCTION',
        COMPLETED: 'IMPLEMENTED',
        VERIFIED: 'POST_IMPLEMENTATION_MONITORING',
  };
      const mappedStatus =
        statusMap[patch.reviewStatus] || statusMap[patch.implementationStatus] || 'BUDGETED';
      const res = await speedtwinApi.strategy.updateImplementation(item.backendTrackerId, {
        status: mappedStatus,
        actualCostINR: patch.actualCostINR ?? item.actualCostINR ?? null,
        notes: patch.completionRecord || patch.notes || label || '',
      });
      if (!res.ok) {
        setTrackerNotice({ type: 'error', text: res.error || 'Backend update failed (sign in as Engineer/Reviewer).' });
        return;
      }
    }
    updateStrategyDraftItem(item.draftId, patch);
    if (label) setTrackerNotice({ type: 'ok', text: label });
  };

  const handleFreezeBaseline = async (item) => {
    const frozenTimestamp = new Date().toISOString();
    let backendTrackerId = item.backendTrackerId || null;
    let trackerCode = item.trackerCode || null;

    if (backendLive && isValidMongoObjectId(item.segmentId)) {
      const res = await speedtwinApi.digitalTwin.createTracker({
        segmentId: item.segmentId,
        interventionCode: item.conceptId || 'INTERVENTION_DRAFT',
        interventionName: item.title,
        category: item.categoryId || 'speed_management',
        estimatedCostINR: item.indicativeCostINR || 0,
        notes: item.notes || 'Frozen baseline created from Strategy Implementation Tracker',
      });
      if (!res.ok) {
    setTrackerNotice({
          type: 'error',
          text: res.error || 'Failed to freeze baseline in MongoDB (sign in as Engineer/Reviewer).',
        });
        return;
      }
      backendTrackerId = String(res.data?.tracker?._id || '');
      trackerCode = res.data?.tracker?.trackerCode || null;
    }

    updateStrategyDraftItem(item.draftId, {
      baselineFrozenAt: frozenTimestamp,
      backendTrackerId,
      trackerCode,
      completionRecord: item.completionRecord || 'Baseline snapshot frozen prior to works',
    });
    setTrackerNotice({
      type: 'ok',
      text: trackerCode
        ? `Persisted frozen baseline tracker ${trackerCode} in MongoDB for Seg ${item.segmentNumber}. View in Self-Learning Twin.`
        : `Baseline frozen for Seg ${item.segmentNumber} (${item.title}). View lifecycle in Self-Learning Twin.`,
    });
  };

  const verificationRequiredCount = corridorDrafts.filter(
    (d) => d.status === 'REQUIRES_FIELD_VERIFICATION'
  ).length;
  const approvedCount = corridorDrafts.filter((d) => d.reviewStatus === 'APPROVED').length;
  const completedCount = corridorDrafts.filter(
    (d) => d.implementationStatus === 'COMPLETED' || d.implementationStatus === 'VERIFIED'
  ).length;

  return (
    <div className="space-y-5">
      {/* 1. Implementation Tracker Summary */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#C2F75B]">
              <ClipboardList className="h-4 w-4" />
              <span>V10 Intervention Implementation Tracker</span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5F5F3]">
              {strategyData.corridor.code} · {strategyData.corridor.name}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B8BBC0]">
              Tracks proposal lifecycle from draft planning through role-gated review, baseline
              freeze, actual INR expenditure, implementation date, before/after field evidence, and
              completion records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!canApprove && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#484A4E] bg-[#232426] px-3 py-2 text-xs font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/50 hover:text-[#C2F75B] cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5 text-[#FFB547]" />
                <span>Sign in as Engineer / Reviewer to Approve</span>
              </button>
            )}
            <div className="rounded-xl border border-[#393A3D] bg-[#232426] px-4 py-2 text-right text-xs tabular-nums">
              <div className="text-[10px] text-[#A1A5AC]">Est. vs Actual Cost</div>
              <div className="font-display text-sm font-extrabold text-[#C2F75B]">
                {manualSummary.hasAnyPricedItem ? formatINRCompact(manualSummary.allocatedINR) : 'Unpriced'}{' '}
                <span className="text-[#A1A5AC]">/</span>{' '}
                <span className="text-[#F5F5F3]">
                  {totalActualCostINR > 0 ? formatINRCompact(totalActualCostINR) : '₹0 logged'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#393A3D] bg-[#393A3D] sm:grid-cols-4 text-xs tabular-nums">
          <div className="bg-[#232426] px-3.5 py-2.5">
            <div className="text-[10px] text-[#A1A5AC]">Tracked Proposals</div>
            <div className="mt-0.5 font-display text-base font-extrabold text-[#F5F5F3]">
              {corridorDrafts.length}
            </div>
            <div className="text-[10px] text-[#A1A5AC]">
              Across {manualSummary.coveredSegmentCount} segments
            </div>
          </div>
          <div className="bg-[#232426] px-3.5 py-2.5">
            <div className="text-[10px] text-[#A1A5AC]">Approved (Role-Gated)</div>
            <div className="mt-0.5 font-display text-base font-extrabold text-[#32D296]">
              {approvedCount}
            </div>
            <div className="text-[10px] text-[#A1A5AC]">Server RBAC enforced when live</div>
          </div>
          <div className="bg-[#232426] px-3.5 py-2.5">
            <div className="text-[10px] text-[#A1A5AC]">Implemented / Verified</div>
            <div className="mt-0.5 font-display text-base font-extrabold text-[#38BDF8]">
              {completedCount}
            </div>
            <div className="text-[10px] text-[#A1A5AC]">
              {verificationRequiredCount} pending field check
            </div>
          </div>
          <div className="bg-[#232426] px-3.5 py-2.5">
            <div className="text-[10px] text-[#A1A5AC]">Planning Envelope</div>
            <div className="mt-0.5 font-display text-base font-extrabold text-[#FFB547]">
              {formatINRCompact(budgetINR)}
            </div>
            <div className="text-[10px] text-[#A1A5AC]">
              {strategyData.evidenceGapSegments.length} corridor evidence gaps
            </div>
          </div>
        </div>

        {trackerNotice && (
          <div
            className={`rounded-xl border px-3.5 py-2 text-xs ${
              trackerNotice.type === 'error'
                ? 'border-[#FF5267]/40 bg-[#2F1D21] text-[#FFA3AE]'
                : 'border-[#32D296]/40 bg-[#1C2D27] text-[#32D296]'
            }`}
          >
            {trackerNotice.text}
          </div>
        )}
      </section>

      {/* 2. Structured Filterable & Editable Implementation Tracker Table */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#393A3D] pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Implementation Lifecycle &amp; Evidence Register
            </h3>
            <p className="text-[11px] text-[#A1A5AC]">
              Update review status, implementation stage, actual cost (INR), dates, and before/after
              field evidence notes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter plan by intervention category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="st-focus-ring rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1.5 text-[11px] font-medium text-[#E3E4E5] cursor-pointer"
            >
              <option value="ALL">All categories</option>
              {INTERVENTION_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#393A3D] bg-[#232426] p-0.5">
              {[
                { id: 'ALL', label: 'All statuses' },
                ...DRAFT_PLANNING_STATUSES.map((st) => ({ id: st.id, label: st.shortLabel })),
              ].map((opt) => {
                const active = statusFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`st-interactive st-focus-ring rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                      active
                        ? 'bg-[#303925] text-[#C2F75B]'
                        : 'text-[#A1A5AC] hover:text-[#F5F5F3]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {corridorDrafts.length === 0 ? (
          <div className="py-10 text-center space-y-2.5">
            <div className="text-xs text-[#B8BBC0]">
              No draft interventions have been added for {strategyData.corridor.code} yet.
            </div>
            <button
              type="button"
              onClick={() => setStrategyTab('planner')}
              className="st-interactive rounded-xl bg-[#C2F75B] px-4 py-2 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] cursor-pointer"
            >
              Open Intervention Planner
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Compact Sort Controls */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A1A5AC]">
              <span>Sort by:</span>
              {[
                { id: 'startKm', label: 'Chainage' },
                { id: 'segmentNumber', label: 'Segment' },
                { id: 'indicativeCostINR', label: 'Est. Cost' },
                { id: 'priorityScore', label: 'Priority' },
              ].map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => handleSort(col.id)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 cursor-pointer ${
                    sortField === col.id
                      ? 'border-[#C2F75B]/50 bg-[#303925] text-[#C2F75B]'
                      : 'border-[#484A4E] bg-[#232426] text-[#B8BBC0] hover:text-[#F5F5F3]'
                  }`}
                >
                  <span>{col.label}</span>
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              ))}
            </div>

            {filteredAndSorted.map((item) => {
              const cat = INTERVENTION_CATEGORY_MAP[item.categoryId];
              const decMeta = DECISION_META[item.decision];
              const reviewStatus = item.reviewStatus || 'PENDING_REVIEW';
              const implStatus = item.implementationStatus || 'NOT_STARTED';

              return (
                <div
                  key={item.draftId}
                  className="rounded-xl border border-[#393A3D] bg-[#232426] p-4 space-y-3"
                >
                  {/* Top Row: Segment, Treatment, Statuses & Actions */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-display font-bold text-[#F5F5F3] tabular-nums">
                          Seg {item.segmentNumber} ({item.startKm.toFixed(2)}–{item.endKm.toFixed(2)}{' '}
                          km)
                        </span>
                        <span
                          className="inline-flex items-center gap-1 font-medium text-[11px]"
                          style={{ color: cat?.color }}
                        >
                          <CategoryIcon categoryId={item.categoryId} className="h-3.5 w-3.5" />
                          <span>{cat?.shortLabel}</span>
                        </span>
                        <span
                          className="rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            borderColor: decMeta?.borderColor,
                            backgroundColor: decMeta?.softBg,
                            color: decMeta?.softText,
                          }}
                        >
                          {decMeta?.shortLabel}
                        </span>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            reviewStatus === 'APPROVED'
                              ? 'border-[#32D296]/45 bg-[#1C2D27] text-[#32D296]'
                              : 'border-[#FFB547]/40 bg-[#2E281C] text-[#FFE2B3]'
                          }`}
                        >
                          {reviewStatus.replace(/_/g, ' ')}
                        </span>
                        {item.baselineFrozenAt && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#38BDF8]/40 bg-[#1E2A32] px-1.5 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                            <Snowflake className="h-3 w-3" />
                            Baseline Frozen
                          </span>
                        )}
                      </div>
                      <h4 className="font-display text-sm font-bold text-[#F5F5F3]">{item.title}</h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleFreezeBaseline(item)}
                        className="st-interactive inline-flex items-center gap-1 rounded-lg border border-[#38BDF8]/40 bg-[#1E2A32] px-2.5 py-1 text-[11px] font-semibold text-[#38BDF8] hover:border-[#38BDF8]/65 cursor-pointer"
                      >
                        <Snowflake className="h-3 w-3" />
                        <span>{item.baselineFrozenAt ? 'Baseline Frozen' : 'Freeze Baseline'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canApprove}
                        title={
                          canApprove
                            ? 'Approve intervention (enforced server-side)'
                            : 'Requires authenticated Engineer / Reviewer role'
                        }
                        onClick={() =>
                          handleTrackerPatch(
                            item,
                            { reviewStatus: 'APPROVED' },
                            `Approved Seg ${item.segmentNumber} intervention.`
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                          canApprove
                            ? 'border-[#32D296]/45 bg-[#1C2D27] text-[#32D296] hover:border-[#32D296] cursor-pointer'
                            : 'border-[#393A3D] bg-[#1C1D1F] text-[#797D84] cursor-not-allowed'
                        }`}
                      >
                        {canApprove ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )}
                        <span>Approve</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => focusStrategyMapSegment(item.segmentId, 'planner')}
                        className="st-interactive inline-flex items-center gap-1 rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-2 py-1 text-[11px] font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/50 hover:text-[#C2F75B] cursor-pointer"
                      >
                        <MapPin className="h-3 w-3" />
                        <span>Map</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => removeStrategyDraftIntervention(item.draftId)}
                        aria-label={`Remove ${item.title}`}
                        className="st-interactive rounded-lg border border-[#484A4E] p-1.5 text-[#B8BBC0] hover:border-[#FF5267]/50 hover:text-[#FFA3AE] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Implementation Tracking Fields */}
                  <div className="grid grid-cols-1 gap-2.5 border-t border-[#393A3D] pt-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
                    <div>
                      <label className="block text-[10px] text-[#A1A5AC] mb-1">Proposal Status</label>
                      <select
                        value={item.status}
                        onChange={(e) => handleTrackerPatch(item, { status: e.target.value })}
                        className="st-focus-ring w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1.5 text-[11px] text-[#E3E4E5] cursor-pointer"
                      >
                        {DRAFT_PLANNING_STATUSES.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.shortLabel}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] text-[#A1A5AC] mb-1">
                        Implementation Stage
                      </label>
                      <select
                        value={implStatus}
                        onChange={(e) =>
                          handleTrackerPatch(item, { implementationStatus: e.target.value })
                        }
                        className="st-focus-ring w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1.5 text-[11px] text-[#E3E4E5] cursor-pointer"
                      >
                        {IMPLEMENTATION_STATUSES.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] text-[#A1A5AC] mb-1">
                        Est. Cost: {formatINR(item.indicativeCostINR, 'Unpriced')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder="Actual cost (INR)"
                        value={item.actualCostINR ?? ''}
                        onChange={(e) =>
                          handleTrackerPatch(item, {
                            actualCostINR: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="st-focus-ring w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1.5 text-[11px] text-[#F5F5F3] placeholder-[#797D84] tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] text-[#A1A5AC] mb-1">
                        Implementation Date
                      </label>
                      <input
                        type="date"
                        value={item.implementationDate || ''}
                        onChange={(e) =>
                          handleTrackerPatch(item, { implementationDate: e.target.value })
                        }
                        className="st-focus-ring w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1.5 text-[11px] text-[#F5F5F3]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] text-[#A1A5AC] mb-1">
                        Completion Record
                      </label>
                      <div className="flex items-center gap-1.5">
                        <FileCheck2 className="h-3.5 w-3.5 text-[#C2F75B] shrink-0" />
                        <input
                          type="text"
                          placeholder="Work order / cert ref"
                          value={item.completionRecord || ''}
                          onChange={(e) =>
                            handleTrackerPatch(item, { completionRecord: e.target.value })
                          }
                          className="st-focus-ring w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1.5 text-[11px] text-[#F5F5F3] placeholder-[#797D84]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Before / After Field Evidence Notes */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                    <input
                      type="text"
                      placeholder="Before-implementation field evidence note (baseline V85, signage photos)..."
                      value={item.beforeEvidenceNote || ''}
                      onChange={(e) =>
                        handleTrackerPatch(item, { beforeEvidenceNote: e.target.value })
                      }
                      className="st-focus-ring rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1.5 text-[11px] text-[#E3E4E5] placeholder-[#797D84]"
                    />
                    <input
                      type="text"
                      placeholder="After-implementation field evidence note (post-works V85 ≥ 30 days later)..."
                      value={item.afterEvidenceNote || ''}
                      onChange={(e) =>
                        handleTrackerPatch(item, { afterEvidenceNote: e.target.value })
                      }
                      className="st-focus-ring rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1.5 text-[11px] text-[#E3E4E5] placeholder-[#797D84]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Corridor Evidence Gaps Requiring Field Verification */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-[#FFB547]" />
          <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
            Important Evidence Gaps Requiring Field Verification
          </h3>
        </div>
        <p className="text-xs text-[#B8BBC0]">
          Before finalising rural interventions on {strategyData.corridor.code}, verify missing
          posted speed signs ({strategyData.summary.missingPostedLimitCount} segments), unassessed
          stretches ({strategyData.summary.decisionCounts.CANNOT_ASSESS} segments), and street
          lighting or pedestrian crossing presence in the field.
        </p>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {strategyData.evidenceGapSegments.slice(0, 8).map((seg) => (
            <button
              key={seg.id}
              type="button"
              onClick={() => focusStrategyMapSegment(seg.id, 'planner')}
              className="st-interactive flex flex-col justify-between gap-1 rounded-xl border border-[#393A3D] bg-[#232426] p-3 text-left text-xs hover:border-[#C2F75B]/50 cursor-pointer tabular-nums"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-[#F5F5F3]">
                  Segment {seg.segmentNumber}
                </span>
                <span className="text-[10.5px] text-[#FFB547]">
                  {seg.evidenceCompletenessPct}% evidence
                </span>
              </div>
              <div className="truncate text-[11px] text-[#B8BBC0]">{seg.roadContext}</div>
              <div className="text-[10px] text-[#A1A5AC]">
                {seg.decision === 'CANNOT_ASSESS'
                  ? 'Cannot assess — missing inputs'
                  : seg.recordedPostedLimitKmh === null
                    ? 'Posted speed limit unverified'
                    : 'Incomplete field audit'}
              </div>
            </button>
          ))}
        </div>
      </section>

      <div className="flex items-start gap-2.5 rounded-xl border border-[#393A3D] bg-[#232426] px-4 py-3 text-[11px] text-[#B8BBC0]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2F75B]" />
        <span>
          Once a baseline is frozen and implementation is completed with genuine post-treatment
          field observations, open the <strong>Self-Learning Twin</strong> tab to evaluate outcomes
          under human review.
        </span>
      </div>
    </div>
  );
}
