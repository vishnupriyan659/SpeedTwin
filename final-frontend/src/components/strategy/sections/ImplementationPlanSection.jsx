import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Lock, Snowflake } from 'lucide-react';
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
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useStrategyStudio } from '../StrategyContext.jsx';
import {
  LocateMapButton,
  RemoveInterventionButton,
  ApprovalStampButton,
  HangingDetailTab,
  TreatmentObjectGlyph,
} from '../StrategyControls.jsx';

const IMPLEMENTATION_STATUSES = [
  { id: 'NOT_STARTED', label: 'Not started' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'VERIFIED', label: 'Field verified' },
];

/**
 * Interactive Implementation Record Editor rendered cleanly inside the suspended detail sheet
 */
function ImplementationRecordEditor({
  item,
  canApprove,
  onLocalField,
  onTrackerPatch,
  onFreezeBaseline,
  onLocate,
}) {
  const reviewStatus = item.reviewStatus || 'PENDING_REVIEW';
  const implStatus = item.implementationStatus || 'NOT_STARTED';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3A7AF]/60 pb-3">
        <div className="flex items-center gap-2.5">
          <TreatmentObjectGlyph
            conceptId={item.conceptId}
            categoryId={item.categoryId}
            size={30}
          />
          <div>
            <div className="font-sign text-xs font-bold text-[#B83F59]">
              SEG {item.segmentNumber} · {item.startKm.toFixed(2)}–{item.endKm.toFixed(2)} km
            </div>
            <div className="text-[11px] text-[#6E4458]">
              Review: <strong>{reviewStatus.replace(/_/g, ' ')}</strong>
              {item.baselineFrozenAt ? ' · Baseline Frozen' : ''}
            </div>
          </div>
        </div>
        <LocateMapButton compact label="Locate" onClick={onLocate} />
      </div>

      {/* Action Buttons: Freeze Baseline & RBAC Approve */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onFreezeBaseline(item)}
          className="st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[#452637] bg-[#FFFDFB] px-3 py-1.5 text-[11px] font-semibold text-[#452637] hover:bg-[#FFF5F2] cursor-pointer"
        >
          <Snowflake className="h-3.5 w-3.5 text-[#B83F59]" />
          <span>{item.baselineFrozenAt ? 'Baseline Frozen' : 'Freeze Baseline'}</span>
        </button>

        <ApprovalStampButton
          locked={!canApprove}
          approved={reviewStatus === 'APPROVED'}
          label={reviewStatus === 'APPROVED' ? 'Approved' : 'Approve Proposal'}
          title={
            canApprove
              ? 'Approve intervention (enforced server-side)'
              : 'Requires authenticated Engineer / Reviewer role'
          }
          onClick={() =>
            onTrackerPatch(
              item,
              { reviewStatus: 'APPROVED' },
              `Approved Seg ${item.segmentNumber} intervention.`
            )
          }
        />
      </div>

      {/* Editable Engineering Tracking Fields */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
        <div>
          <label className="block text-[11px] font-medium text-[#6E4458] mb-1">
            Proposal Status
          </label>
          <select
            value={item.status}
            onChange={(e) => onTrackerPatch(item, { status: e.target.value })}
            className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-2 text-xs text-[#452637] cursor-pointer"
          >
            {DRAFT_PLANNING_STATUSES.map((st) => (
              <option key={st.id} value={st.id}>
                {st.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#6E4458] mb-1">
            Implementation Stage
          </label>
          <select
            value={implStatus}
            onChange={(e) => onTrackerPatch(item, { implementationStatus: e.target.value })}
            className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-2 text-xs text-[#452637] cursor-pointer"
          >
            {IMPLEMENTATION_STATUSES.map((st) => (
              <option key={st.id} value={st.id}>
                {st.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#6E4458] mb-1">
            Actual Cost (₹ INR) · Est {formatINRCompact(item.indicativeCostINR, 'Unpriced')}
          </label>
          <input
            type="number"
            min={0}
            placeholder="Actual expenditure"
            value={item.actualCostINR ?? ''}
            onChange={(e) =>
              onTrackerPatch(item, {
                actualCostINR: e.target.value === '' ? null : Number(e.target.value),
              })
            }
            className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-2 font-mono text-xs text-[#452637] tabular-nums"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#6E4458] mb-1">
            Implementation Date
          </label>
          <input
            type="date"
            value={item.implementationDate || ''}
            onChange={(e) => onLocalField(item, { implementationDate: e.target.value })}
            onBlur={(e) => onTrackerPatch(item, { implementationDate: e.target.value })}
            className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-2 text-xs text-[#452637]"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-[#6E4458] mb-1">
            Completion / Work-Order Reference
          </label>
          <input
            type="text"
            placeholder="Work order or certification reference"
            value={item.completionRecord || ''}
            onChange={(e) => onLocalField(item, { completionRecord: e.target.value })}
            onBlur={(e) => onTrackerPatch(item, { completionRecord: e.target.value })}
            className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-2 text-xs text-[#452637]"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-[#6E4458] mb-1">
            Before-Implementation Field Evidence
          </label>
          <input
            type="text"
            placeholder="Baseline V85, signage photos, site geometry notes..."
            value={item.beforeEvidenceNote || ''}
            onChange={(e) => onLocalField(item, { beforeEvidenceNote: e.target.value })}
            onBlur={(e) => onTrackerPatch(item, { beforeEvidenceNote: e.target.value })}
            className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-2 text-xs text-[#452637]"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-[#6E4458] mb-1">
            After-Implementation Field Evidence
          </label>
          <input
            type="text"
            placeholder="Post-works V85 observations (≥ 30 days after works)..."
            value={item.afterEvidenceNote || ''}
            onChange={(e) => onLocalField(item, { afterEvidenceNote: e.target.value })}
            onBlur={(e) => onTrackerPatch(item, { afterEvidenceNote: e.target.value })}
            className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-2 text-xs text-[#452637]"
          />
        </div>
      </div>
    </div>
  );
}

export default function ImplementationPlanSection({ strategyData, corridorDrafts }) {
  const { locateOnMap, openDetailPanel, detailPanel } = useStrategyStudio();

  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortField, setSortField] = useState('startKm');
  const [sortDir, setSortDir] = useState('asc');
  const [trackerNotice, setTrackerNotice] = useState(null);
  const [editingDraftId, setEditingDraftId] = useState(null);
  const [persistedTrackers, setPersistedTrackers] = useState([]);

  const backendLive = isBackendConfigured();
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const budgetINR = useAppStore((s) => s.strategy.budget.budgetINR);
  const updateStrategyDraftItem = useAppStore((s) => s.updateStrategyDraftItem);
  const removeStrategyDraftIntervention = useAppStore((s) => s.removeStrategyDraftIntervention);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);

  const canApprove =
    auth.isAuthenticated &&
    ['engineer', 'reviewer', 'authority_reviewer', 'admin'].includes(
      String(auth.user?.role || '').toLowerCase()
    );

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

  useEffect(() => {
    if (!backendLive || !isValidMongoObjectId(strategyData?.corridor?.id)) {
      setPersistedTrackers([]);
      return undefined;
    }
    let active = true;
    speedtwinApi.strategy.listImplementations(strategyData.corridor.id).then((res) => {
      if (active && res.ok && Array.isArray(res.data?.trackers)) {
        setPersistedTrackers(res.data.trackers);
      }
    });
    return () => {
      active = false;
    };
  }, [backendLive, strategyData?.corridor?.id]);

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

  const handleLocalDraftField = (item, patch) => {
    updateStrategyDraftItem(item.draftId, patch);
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
      const merged = { ...item, ...patch };
      const mappedStatus =
        statusMap[merged.reviewStatus] || statusMap[merged.implementationStatus] || 'BUDGETED';
      const combinedNotes = [
        merged.completionRecord ? `Ref: ${merged.completionRecord}` : null,
        merged.implementationDate ? `Date: ${merged.implementationDate}` : null,
        merged.beforeEvidenceNote ? `Before: ${merged.beforeEvidenceNote}` : null,
        merged.afterEvidenceNote ? `After: ${merged.afterEvidenceNote}` : null,
        merged.notes || label || null,
      ]
        .filter(Boolean)
        .join(' | ');
      const res = await speedtwinApi.strategy.updateImplementation(item.backendTrackerId, {
        status: mappedStatus,
        actualCostINR: merged.actualCostINR ?? null,
        notes: combinedNotes,
      });
      if (!res.ok) {
        setTrackerNotice({
          type: 'error',
          text: res.error || 'Backend update failed (sign in as Engineer/Reviewer).',
        });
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
        notes: item.notes || 'Frozen baseline created from Strategy Implementation Plan',
      });
      if (!res.ok) {
        setTrackerNotice({
          type: 'error',
          text:
            res.error || 'Failed to freeze baseline in MongoDB (sign in as Engineer/Reviewer).',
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
        ? `Persisted frozen baseline tracker ${trackerCode} in MongoDB for Seg ${item.segmentNumber}.`
        : `Baseline frozen for Seg ${item.segmentNumber} (${item.title}). View in Digital Twin.`,
    });
  };

  // Re-sync live editing sheet when item state updates
  const activeEditingItem = useMemo(
    () => corridorDrafts.find((d) => d.draftId === editingDraftId) || null,
    [corridorDrafts, editingDraftId]
  );

  useEffect(() => {
    if (!activeEditingItem || detailPanel?.id !== `impl-record-${activeEditingItem.draftId}`) return;
    openDetailPanel({
      id: `impl-record-${activeEditingItem.draftId}`,
      wide: true,
      forceOpen: true,
      kicker: `Implementation Record · ${strategyData.corridor.code}`,
      title: activeEditingItem.title,
      subtitle: `Segment ${activeEditingItem.segmentNumber} · Update stage, expenditure, baseline freeze & evidence`,
      render: () => (
        <ImplementationRecordEditor
          item={activeEditingItem}
          canApprove={canApprove}
          onLocalField={handleLocalDraftField}
          onTrackerPatch={handleTrackerPatch}
          onFreezeBaseline={handleFreezeBaseline}
          onLocate={() => locateOnMap(activeEditingItem.segmentId)}
        />
      ),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEditingItem, canApprove]);

  const openRecordEditor = (item) => {
    setEditingDraftId(item.draftId);
    openDetailPanel({
      id: `impl-record-${item.draftId}`,
      wide: true,
      forceOpen: true,
      kicker: `Implementation Record · ${strategyData.corridor.code}`,
      title: item.title,
      subtitle: `Segment ${item.segmentNumber} · Update stage, expenditure, baseline freeze & evidence`,
      render: () => (
        <ImplementationRecordEditor
          item={item}
          canApprove={canApprove}
          onLocalField={handleLocalDraftField}
          onTrackerPatch={handleTrackerPatch}
          onFreezeBaseline={handleFreezeBaseline}
          onLocate={() => locateOnMap(item.segmentId)}
        />
      ),
    });
  };

  // Highway Kilometre-Stone Stages derived strictly from real tracked counts (zero fabricated schedules)
  const milestones = useMemo(() => {
    const verifyCount = corridorDrafts.filter(
      (d) => d.status === 'REQUIRES_FIELD_VERIFICATION'
    ).length;
    const approvedCount = corridorDrafts.filter((d) => d.reviewStatus === 'APPROVED').length;
    const frozenCount =
      corridorDrafts.filter((d) => Boolean(d.baselineFrozenAt)).length +
      (backendLive ? persistedTrackers.length : 0);
    const inProgressCount = corridorDrafts.filter(
      (d) => d.implementationStatus === 'IN_PROGRESS'
    ).length;
    const completedCount = corridorDrafts.filter(
      (d) => d.implementationStatus === 'COMPLETED' || d.implementationStatus === 'VERIFIED'
    ).length;

    return [
      {
        km: 'KM 01',
        id: 'drafted',
        title: 'Proposal Drafted',
        count: corridorDrafts.length,
        detail:
          'Preliminary rural road safety measures drafted on corridor segments with optional indicative cost assumptions.',
        gate: 'Open for engineering drafting',
      },
      {
        km: 'KM 02',
        id: 'verify',
        title: 'Field Verification',
        count: verifyCount,
        detail:
          'Site geometry survey, missing speed sign audit, sight-distance check, and right-of-way confirmation.',
        gate: `${strategyData.evidenceGapSegments.length} corridor evidence gap segments`,
      },
      {
        km: 'KM 03',
        id: 'review',
        title: 'Engineering Approval',
        count: approvedCount,
        detail:
          'Role-gated technical review and approval by an authenticated Engineer or Road Safety Reviewer.',
        gate: 'RBAC Engineer / Reviewer role required',
      },
      {
        km: 'KM 04',
        id: 'frozen',
        title: 'Baseline Frozen',
        count: frozenCount,
        detail:
          'Pre-works operating speed and risk snapshot locked prior to physical civil works so Digital Twin learning remains valid.',
        gate: 'Required before Digital Twin evaluation',
      },
      {
        km: 'KM 05',
        id: 'works',
        title: 'Works In Progress',
        count: inProgressCount,
        detail:
          'Active roadside civil installation, signage mounting, thermoplastic markings, and actual INR expenditure logging.',
        gate: 'Log work-order reference & actual cost',
      },
      {
        km: 'KM 06',
        id: 'verified',
        title: 'Verified & Monitored',
        count: completedCount,
        detail:
          'Completed installation verified in the field and queued for ≥ 30-day post-works speed observation.',
        gate: 'Feeds Self-Learning Digital Twin',
      },
    ];
  }, [corridorDrafts, persistedTrackers.length, backendLive, strategyData.evidenceGapSegments.length]);

  const openMilestoneSheet = (ms) => {
    openDetailPanel({
      id: `impl-ms-${ms.id}`,
      kicker: `Highway Milestone · ${ms.km}`,
      title: ms.title,
      subtitle: `${ms.count} proposal${ms.count === 1 ? '' : 's'} currently at this stage`,
      render: () => (
        <div className="space-y-3 text-xs">
          <p className="text-[#452637]">{ms.detail}</p>
          <div className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFF5F2] p-3 text-[#6E4458]">
            <strong className="text-[#452637]">Stage Requirement:</strong> {ms.gate}
          </div>
          <p className="text-[11px] text-[#9A687A]">
            Counts reflect only your active corridor drafts and connected backend records—SpeedTwin
            never fabricates schedules, approval dates, or signing authorities.
          </p>
        </div>
      ),
    });
  };

  const openEvidenceGapsSheet = () => {
    openDetailPanel({
      id: 'impl-gaps',
      wide: true,
      kicker: `${strategyData.corridor.code} · Site Survey Required`,
      title: `Corridor Field Verification Gaps (${strategyData.evidenceGapSegments.length})`,
      subtitle: `${strategyData.summary.missingPostedLimitCount} missing speed signs · ${strategyData.summary.decisionCounts.CANNOT_ASSESS} cannot-assess segments`,
      render: () => (
        <div className="divide-y divide-[#E3A7AF]/55 tabular-nums">
          {strategyData.evidenceGapSegments.map((seg) => (
            <div key={seg.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-sign font-bold text-[#452637]">
                    SEG {seg.segmentNumber}
                  </span>
                  <span className="font-mono text-[11px] text-[#B45309]">
                    {seg.evidenceCompletenessPct}% evidence
                  </span>
                </div>
                <div className="truncate text-[11px] text-[#6E4458]">
                  {seg.roadContext} ·{' '}
                  {seg.decision === 'CANNOT_ASSESS'
                    ? 'Cannot assess — missing inputs'
                    : seg.recordedPostedLimitKmh === null
                      ? 'Posted speed limit unverified'
                      : 'Incomplete field audit'}
                </div>
              </div>
              <LocateMapButton compact label="Locate" onClick={() => locateOnMap(seg.id)} />
            </div>
          ))}
        </div>
      ),
    });
  };

  const openPolicySheet = () => {
    openDetailPanel({
      id: 'impl-policy',
      kicker: 'Engineering Governance',
      title: 'RBAC Approval & Baseline Freeze Policy',
      subtitle: 'Server-enforced approval gates when connected to MongoDB backend',
      render: () => (
        <div className="space-y-3 text-xs text-[#6E4458]">
          <p>
            Approving proposals and committing expenditure trackers requires an authenticated{' '}
            <strong className="text-[#452637]">Engineer</strong> or{' '}
            <strong className="text-[#452637]">Authorized Reviewer</strong> role.
          </p>
          <p>
            Freezing a baseline captures the pre-implementation operating speed and risk profile so
            that post-works field surveys can be evaluated honestly in the Digital Twin.
          </p>
        </div>
      ),
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Unboxed Implementation Journey Header */}
      <section className="space-y-4 border-b border-[#E3A7AF]/65 pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-sign font-bold tracking-[0.06em] text-[#B83F59]">
                CORRIDOR DELIVERY JOURNEY · {strategyData.corridor.code}
              </span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="font-serif text-xl font-semibold text-[#452637]">
              Implementation Plan &amp; Kilometre-Stone Progress
            </h2>
            <p className="text-xs leading-relaxed text-[#6E4458]">
              Track drafted interventions from preliminary screening through field verification,
              role-gated approval, baseline freeze, actual INR expenditure, and post-works evidence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!canApprove && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] px-3 py-1.5 text-xs font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer whitespace-nowrap"
              >
                <Lock className="h-3.5 w-3.5 text-[#B83F59]" />
                <span>Reviewer Sign-In</span>
              </button>
            )}
            <div className="text-right font-mono text-xs tabular-nums">
              <div className="text-[10.5px] font-sans text-[#9A687A]">Est. / Actual Spend</div>
              <div className="font-bold text-[#452637]">
                <span className="text-[#B83F59]">
                  {manualSummary.hasAnyPricedItem
                    ? formatINRCompact(manualSummary.allocatedINR)
                    : 'Unpriced'}
                </span>{' '}
                / {totalActualCostINR > 0 ? formatINRCompact(totalActualCostINR) : '₹0 logged'}
              </div>
            </div>
          </div>
        </div>

        {trackerNotice && (
          <div
            className={`rounded-xl border px-4 py-2 text-xs ${
              trackerNotice.type === 'error'
                ? 'border-[#FF4D61]/45 bg-[#FFF0F2] text-[#D12E47]'
                : 'border-[#B83F59]/45 bg-[#FFF5F2] text-[#B83F59]'
            }`}
          >
            {trackerNotice.text}
          </div>
        )}

        {/* 2. Signature Highway Kilometre-Stone Visual Journey */}
        <div className="relative pt-2">
          {/* Continuous highway route rail behind milestones */}
          <div
            className="pointer-events-none hidden lg:block absolute left-8 right-8 top-[46px] h-[3px] rounded-full bg-[#452637]/18"
            aria-hidden="true"
          >
            <div className="h-full w-full border-t border-dashed border-[#B83F59]/45" />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {milestones.map((ms) => {
              const hasItems = ms.count > 0;
              return (
                <button
                  key={ms.id}
                  type="button"
                  onClick={() => openMilestoneSheet(ms)}
                  className="st-focus-ring group relative flex flex-col items-center text-center cursor-pointer"
                >
                  {/* Roadside Indian Highway Kilometre Stone */}
                  <div
                    className={`relative z-10 flex h-14 w-16 flex-col overflow-hidden rounded-t-[26px] rounded-b-md border transition-transform duration-200 group-hover:-translate-y-0.5 ${
                      hasItems
                        ? 'border-[#452637] bg-[#FFFDFB] shadow-[0_8px_18px_rgba(69,38,55,0.14)]'
                        : 'border-[#E3A7AF] bg-[#FFF9F6]'
                    }`}
                  >
                    <div
                      className={`py-1 font-sign text-[9.5px] font-bold tracking-[0.06em] ${
                        hasItems
                          ? 'bg-[#F5D9A6] text-[#452637]'
                          : 'bg-[#F6E2E4] text-[#9A687A]'
                      }`}
                    >
                      {ms.km}
                    </div>
                    <div className="flex flex-1 items-center justify-center font-mono text-sm font-bold tabular-nums text-[#452637]">
                      {ms.count}
                    </div>
                  </div>

                  <div className="mt-2 text-xs font-semibold text-[#452637] group-hover:text-[#B83F59]">
                    {ms.title}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Unboxed Implementation Register */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-base font-semibold text-[#452637]">
              Tracked Proposals Register ({filteredAndSorted.length})
            </h3>
            <p className="text-xs text-[#6E4458]">
              Click <strong>Edit Record</strong> on any row to open its implementation sheet, log
              expenditure, freeze the baseline, or apply RBAC approval.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter plan by intervention category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="st-focus-ring rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] px-2.5 py-1.5 text-xs font-medium text-[#452637] cursor-pointer"
            >
              <option value="ALL">All categories</option>
              {INTERVENTION_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] p-0.5">
              {[
                { id: 'ALL', label: 'All' },
                ...DRAFT_PLANNING_STATUSES.map((st) => ({ id: st.id, label: st.shortLabel })),
              ].map((opt) => {
                const active = statusFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#452637] text-[#FFFDFB]'
                        : 'text-[#6E4458] hover:text-[#452637]'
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
          <div className="rounded-2xl border border-dashed border-[#E3A7AF] bg-[#FFFDFB] py-10 text-center space-y-3">
            <div className="text-xs text-[#6E4458]">
              No draft interventions have been added for {strategyData.corridor.code} yet.
            </div>
            <button
              type="button"
              onClick={() => setStrategyTab('planner')}
              className="st-focus-ring rounded-xl border border-[#452637] bg-[#B83F59] px-4 py-2 text-xs font-semibold text-[#FFFDFB] hover:bg-[#9E324A] cursor-pointer"
            >
              Open Intervention Planner
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Compact Sort Strip */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#9A687A]">
              <span>Sort:</span>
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
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold cursor-pointer ${
                    sortField === col.id
                      ? 'border-[#452637] bg-[#452637] text-[#FFFDFB]'
                      : 'border-[#E3A7AF]/75 bg-[#FFFDFB] text-[#6E4458] hover:border-[#B83F59]'
                  }`}
                >
                  <span>{col.label}</span>
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              ))}
            </div>

            <div className="divide-y divide-[#E3A7AF]/60 border-y border-[#E3A7AF]/70 tabular-nums">
              {filteredAndSorted.map((item) => {
                const cat = INTERVENTION_CATEGORY_MAP[item.categoryId];
                const decMeta = DECISION_META[item.decision];
                const reviewStatus = item.reviewStatus || 'PENDING_REVIEW';
                const implStatus = item.implementationStatus || 'NOT_STARTED';

                return (
                  <div
                    key={item.draftId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <TreatmentObjectGlyph
                        conceptId={item.conceptId}
                        categoryId={item.categoryId}
                        size={30}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-sign text-xs font-bold text-[#B83F59]">
                            SEG {item.segmentNumber}
                          </span>
                          <span className="font-semibold text-[#452637]">{item.title}</span>
                          <span className="text-[11px] font-semibold" style={{ color: decMeta?.color }}>
                            · {decMeta?.shortLabel}
                          </span>
                          {item.baselineFrozenAt && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E7A56]">
                              <Snowflake className="h-3 w-3" />
                              Frozen
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6E4458]">
                          <span>{cat?.shortLabel}</span>
                          <span>·</span>
                          <span>{reviewStatus.replace(/_/g, ' ')}</span>
                          <span>·</span>
                          <span>
                            {IMPLEMENTATION_STATUSES.find((s) => s.id === implStatus)?.label ||
                              'Not started'}
                          </span>
                          <span>·</span>
                          <span className="font-mono">
                            Est {formatINRCompact(item.indicativeCostINR, 'Unpriced')}
                            {item.actualCostINR
                              ? ` / Actual ${formatINRCompact(item.actualCostINR)}`
                              : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openRecordEditor(item)}
                        className="st-focus-ring rounded-lg border border-[#452637] bg-[#452637] px-3 py-1.5 text-[11px] font-semibold text-[#FFFDFB] hover:bg-[#5B3249] cursor-pointer whitespace-nowrap"
                      >
                        Edit Record
                      </button>
                      <LocateMapButton
                        compact
                        label="Locate"
                        onClick={() => locateOnMap(item.segmentId)}
                      />
                      <RemoveInterventionButton
                        onClick={() => removeStrategyDraftIntervention(item.draftId)}
                        ariaLabel={`Remove ${item.title}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 4. Bottom Hanging Engineering Rail */}
      <section className="border-t border-[#E3A7AF]/65 pt-0">
        <div className="flex flex-wrap items-start gap-2.5">
          <HangingDetailTab
            label="Corridor Field Verification Gaps"
            value={`${strategyData.evidenceGapSegments.length} segs`}
            active={detailPanel?.id === 'impl-gaps'}
            onClick={openEvidenceGapsSheet}
          />
          <HangingDetailTab
            label="RBAC Approval & Baseline Policy"
            value={canApprove ? 'Authorized' : 'Locked'}
            active={detailPanel?.id === 'impl-policy'}
            onClick={openPolicySheet}
          />
        </div>
      </section>
    </div>
  );
}
