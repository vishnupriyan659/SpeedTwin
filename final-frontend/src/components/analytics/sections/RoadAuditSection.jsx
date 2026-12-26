import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mountain,
  AlertTriangle,
  Plus,
  Lock,
  ArrowRight,
  X,
} from 'lucide-react';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import { buildPreviewRoadAudits } from '../../../services/previewFixtures.js';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { MOTION_EASE } from '../../../motion/motionTokens.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import { useAnalyticsStudio } from '../AnalyticsContext.jsx';
import { RoadCrossSectionDiagram } from '../AnalyticsGraphics.jsx';
import {
  CloseInstrumentButton,
  HangingDetailTab,
  LocateMapButton,
  SegmentNavArrows,
  UploadEvidenceButton,
  VerifyStampButton,
} from '../AnalyticsControls.jsx';

const ALLOWED_SURVEY_EXTENSIONS = ['.csv', '.geojson', '.json', '.jpg', '.jpeg', '.png', '.webp'];
const ALLOWED_SURVEY_MIMES = [
  'text/csv',
  'application/geo+json',
  'application/json',
  'image/jpeg',
  'image/png',
  'image/webp',
];

const HYPOTHETICAL_TREATMENTS = [
  {
    id: 'chevron_rumble',
    label: 'Curve Chevron Delineation + Transverse Rumble Strips',
    indicativeOperatingSpeedDeltaKmh: -8,
    indicativeSightMarginNote: 'Improves curve approach visual cueing prior to entry.',
    estimatedScope: 'Low-cost signage & road marking package',
  },
  {
    id: 'shoulder_widening',
    label: 'Paved Shoulder Widening (1.5 m) + Edge Line Reflectors',
    indicativeOperatingSpeedDeltaKmh: -4,
    indicativeSightMarginNote: 'Provides recovery margin for two-wheelers and pedestrians.',
    estimatedScope: 'Civil shoulder strengthening & drainage works',
  },
  {
    id: 'school_gateway',
    label: 'School/Village Gateway Treatment + Raised Crossing',
    indicativeOperatingSpeedDeltaKmh: -12,
    indicativeSightMarginNote: 'Physically reinforces speed transition at vulnerable frontage.',
    estimatedScope: 'Traffic calming civil works + IRC:67 gateway signage',
  },
];

const STATUS_TEXT_COLOR = {
  DRAFT: 'text-[#0284C7]',
  PENDING_INSPECTION: 'text-[#B45309]',
  IN_REVIEW: 'text-[#374578]',
  APPROVED: 'text-[#0E7A56]',
  REJECTED: 'text-[#D12E47]',
};

/**
 * Stateful Detail Sheet: Assessment Register & Engineer Review Workflow
 */
function RoadAuditRegisterSheet({
  initialAssessments,
  corridorCode,
  canReview,
  loadingAssessments,
  onOpenAuth,
  onLocateSegmentNum,
  onReviewDecision,
  onRequestInspection,
}) {
  const [items, setItems] = useState(initialAssessments);
  const [expandedId, setExpandedId] = useState(initialAssessments[0]?.id || null);
  const [localNotice, setLocalNotice] = useState(null);

  const handleDecision = async (id, decision) => {
    const res = await onReviewDecision(id, decision);
    if (res?.ok) {
      setItems((prev) => prev.map((a) => (a.id === id ? { ...a, status: decision } : a)));
      setLocalNotice({ type: 'ok', text: `Record ${id} marked ${decision.replace(/_/g, ' ')}.` });
    } else if (res?.error) {
      setLocalNotice({ type: 'error', text: res.error });
    }
  };

  const handleInspectAssign = async (id) => {
    const res = await onRequestInspection(id);
    if (res?.ok) {
      setItems((prev) => prev.map((a) => (a.id === id ? { ...a, status: 'PENDING_INSPECTION' } : a)));
      setLocalNotice({ type: 'info', text: `Field inspection assigned for ${id}.` });
    } else if (res?.error) {
      setLocalNotice({ type: 'error', text: res.error });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3A7AF]/50 pb-3">
        <span className="text-[12.5px] text-[#6E4458]">
          {loadingAssessments
            ? 'Loading persisted assessments…'
            : `${items.length} assessment record(s) on ${corridorCode}`}
        </span>
        {!canReview && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="st-focus-ring inline-flex items-center gap-1.5 rounded-[8px] border border-[#D9A7B0] bg-[#FFF9F6] px-2.5 py-1 text-[12px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5 text-[#B45309]" />
            <span>Sign in as Engineer</span>
          </button>
        )}
      </div>

      {localNotice && (
        <div
          className={`text-[12.5px] font-medium ${
            localNotice.type === 'error'
              ? 'text-[#D12E47]'
              : localNotice.type === 'ok'
                ? 'text-[#0E7A56]'
                : 'text-[#0284C7]'
          }`}
        >
          {localNotice.text}
        </div>
      )}

      {items.length === 0 ? (
        <p className="py-6 text-[13.5px] text-[#6E4458]">
          No RoadAudit assessments logged for {corridorCode} yet. Use “New Assessment” to draft one.
        </p>
      ) : (
        <div className="divide-y divide-[#E3A7AF]/45">
          {items.map((item) => {
            const expanded = expandedId === item.id;
            return (
              <div key={item.id} className="py-3.5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : item.id)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-mono">
                      <span className="text-[#8F6074]">{item.id}</span>
                      <span className={`font-semibold uppercase ${STATUS_TEXT_COLOR[item.status] || 'text-[#6E4458]'}`}>
                        · {item.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="mt-0.5 font-editorial text-[16px] font-semibold text-[#452637] hover:text-[#B83F59]">
                      {item.title}
                    </div>
                    <div className="text-[12px] text-[#6E4458]">
                      {item.segmentNumber ? `Seg ${item.segmentNumber} · ` : ''}
                      {item.alignmentSummary}
                    </div>
                  </button>

                  {item.segmentNumber && (
                    <LocateMapButton
                      compact
                      label="Locate"
                      onClick={() => onLocateSegmentNum(item.segmentNumber, item.title)}
                    />
                  )}
                </div>

                {expanded && (
                  <div className="space-y-2.5 border-l-2 border-[#E3A7AF] pl-3.5 text-[12.5px] text-[#6E4458]">
                    <div>
                      <strong className="text-[#452637]">Geometric concern:</strong>{' '}
                      {item.narrowingEvidence}
                    </div>
                    <div>
                      <strong className="text-[#452637]">Width &amp; shoulder:</strong>{' '}
                      {item.widthShoulderEvidence}
                    </div>
                    {(item.recommendedImprovements || []).length > 0 && (
                      <div>
                        <strong className="text-[#452637]">Candidate treatments:</strong>{' '}
                        {item.recommendedImprovements.join(' · ')}
                      </div>
                    )}
                    <div className="font-mono text-[11.5px] text-[#8F6074] tabular-nums">
                      Curvature {item.curvatureDegPer100m ?? 0}° · DEM Proxy{' '}
                      {item.estimatedTerrainGradientPct != null
                        ? `${item.estimatedTerrainGradientPct}% (est.)`
                        : 'Pending'}{' '}
                      · By {item.createdBy}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <VerifyStampButton
                    variant="maintenance"
                    label="Request Inspection"
                    onClick={() => handleInspectAssign(item.id)}
                  />
                  {canReview && (
                    <>
                      <VerifyStampButton
                        variant="confirm"
                        label="Approve"
                        onClick={() => handleDecision(item.id, 'APPROVED')}
                      />
                      <VerifyStampButton
                        variant="reject"
                        label="Reject"
                        onClick={() => handleDecision(item.id, 'REJECTED')}
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function RoadAuditSection({ analytics, filteredSegments }) {
  const reducedMotion = useReducedMotionPref();
  const { corridor } = analytics;
  const backendLive = isBackendConfigured();
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const { locateOnMap, openDetailPanel, detailPanel } = useAnalyticsStudio();

  const canReview =
    auth.isAuthenticated &&
    ['engineer', 'reviewer', 'authority_reviewer', 'admin'].includes(
      String(auth.user?.role || '').toLowerCase()
    );

  const [assessmentsByCorridor, setAssessmentsByCorridor] = useState({});
  const [liveElevationBySeg, setLiveElevationBySeg] = useState({});
  const [loadingAssessments, setLoadingAssessments] = useState(false);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formSegmentNum, setFormSegmentNum] = useState(
    String(filteredSegments[0]?.segmentNumber || 1)
  );
  const [formAlignment, setFormAlignment] = useState('');
  const [formWidthNote, setFormWidthNote] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);
  const [uploadNote, setUploadNote] = useState(null);

  const [selectedTreatmentId, setSelectedTreatmentId] = useState(HYPOTHETICAL_TREATMENTS[0].id);
  const [liveSimResult, setLiveSimResult] = useState(null);
  const [simulating, setSimulating] = useState(false);

  useEffect(() => {
    if (!backendLive || !isValidMongoObjectId(corridor.id)) return undefined;
    let active = true;
    setLoadingAssessments(true);
    speedtwinApi.roadAudit.list(corridor.id).then((res) => {
      if (!active) return;
      setLoadingAssessments(false);
      if (!res.ok) {
        setStatusMessage({
          type: 'error',
          text: res.error || 'Unable to load RoadAudit assessments from backend.',
        });
        return;
      }
      const mapped = (res.data?.assessments || []).map((a) => {
        const lastEv = (a.supportingEvidence || [])
          .slice()
          .reverse()
          .find((s) => /^\[(APPROVED|REJECTED|INSPECTION_ASSIGNED)\]/.test(s));
        const reviewStatus = lastEv?.startsWith('[APPROVED]')
          ? 'APPROVED'
          : lastEv?.startsWith('[REJECTED]')
            ? 'REJECTED'
            : lastEv?.startsWith('[INSPECTION_ASSIGNED]')
              ? 'PENDING_INSPECTION'
              : 'IN_REVIEW';
        const segMatch = analytics.segments.find(
          (s) => s.id === String(a.segmentId) || s.segmentCode === a.segmentCode
        );
        return {
          id: String(a._id),
          corridorId: String(a.corridorId),
          corridorCode: corridor.code,
          segmentId: String(a.segmentId),
          segmentNumber: segMatch?.segmentNumber || null,
          title: `${a.segmentCode} · ${String(a.alignmentRole || 'Road Design Assessment').replace(/_/g, ' ')}`,
          status: reviewStatus,
          createdAt: a.evaluatedAt || a.updatedAt || new Date().toISOString(),
          createdBy: 'SpeedTwin RoadAudit Engine',
          curvatureDegPer100m: segMatch?.curvatureDeg ?? 0,
          alignmentSummary: `${a.curveClassification || 'TANGENT'} · ${a.junctionClassification || 'NONE'}`,
          junctionCount: segMatch?.junctionDensity ?? 0,
          narrowingEvidence:
            (a.identifiedConcerns || [])[0] || 'No major geometric concern flagged from OSM proxy',
          estimatedTerrainGradientPct: null,
          widthShoulderEvidence:
            (a.missingInfrastructureData || []).join(', ') || 'Field confirmation required',
          evidenceGaps: a.missingInfrastructureData || [],
          recommendedImprovements: (a.candidateEngineeringTreatments || []).map(
            (t) => t.name || t.treatmentId
          ),
          provenance: 'CONNECTED_BACKEND',
        };
      });
      setAssessmentsByCorridor((prev) => ({ ...prev, [corridor.id]: mapped }));
    });
    return () => {
      active = false;
    };
  }, [backendLive, corridor.id, corridor.code]);

  const assessments = useMemo(() => {
    if (assessmentsByCorridor[corridor.id]) return assessmentsByCorridor[corridor.id];
    if (backendLive) return [];
    return buildPreviewRoadAudits(corridor.id, corridor.code);
  }, [assessmentsByCorridor, backendLive, corridor.id, corridor.code]);

  const activeSegment = useMemo(() => {
    if (selectedSegmentId) {
      const found = analytics.segments.find((s) => s.id === selectedSegmentId);
      if (found) return found;
    }
    return analytics.priorityQueue?.[0] || filteredSegments[0] || analytics.segments[0] || null;
  }, [selectedSegmentId, analytics.segments, analytics.priorityQueue, filteredSegments]);

  const activeSegIdx = useMemo(() => {
    if (!activeSegment) return -1;
    return analytics.segments.findIndex((s) => s.id === activeSegment.id);
  }, [analytics.segments, activeSegment]);

  const terrainProxyGradientPct = useMemo(() => {
    if (!activeSegment) return null;
    if (liveElevationBySeg[activeSegment.id]?.available) {
      return liveElevationBySeg[activeSegment.id].estimatedGradePct;
    }
    if (backendLive) return null;
    const base = ((activeSegment.segmentNumber * 17) % 34) / 10;
    return Number((0.4 + base).toFixed(1));
  }, [activeSegment, liveElevationBySeg, backendLive]);

  const selectedTreatment =
    HYPOTHETICAL_TREATMENTS.find((t) => t.id === selectedTreatmentId) || HYPOTHETICAL_TREATMENTS[0];

  const handleLocateSegment = (segOrNum, note = null) => {
    const seg =
      typeof segOrNum === 'object' && segOrNum
        ? segOrNum
        : analytics.segments.find((s) => s.segmentNumber === Number(segOrNum));
    if (!seg) return;
    locateOnMap({
      segmentId: seg.id,
      visualMode: 'decision',
      title: `RoadAudit · Seg ${seg.segmentNumber}`,
      contextNote:
        note ||
        `${seg.roadContext} · ${seg.startKm.toFixed(2)}–${seg.endKm.toFixed(2)} km · Curve ${seg.curvatureDeg}°`,
    });
  };

  const updateCorridorAssessments = (updater) => {
    setAssessmentsByCorridor((prev) => {
      const current = prev[corridor.id] || buildPreviewRoadAudits(corridor.id, corridor.code);
      return { ...prev, [corridor.id]: updater(current) };
    });
  };

  const handleReviewDecision = async (assessmentId, decision) => {
    if (!canReview) {
      const err = 'Engineer or Reviewer sign-in is required. Role authorization is enforced server-side.';
      setStatusMessage({ type: 'error', text: err });
      return { ok: false, error: err };
    }
    if (backendLive) {
      const res = await speedtwinApi.roadAudit.review(assessmentId, { status: decision });
      if (!res.ok) {
        const err = res.error || 'Backend rejected review action.';
        setStatusMessage({ type: 'error', text: err });
        return { ok: false, error: err };
      }
    }
    updateCorridorAssessments((list) =>
      list.map((a) => (a.id === assessmentId ? { ...a, status: decision } : a))
    );
    setStatusMessage({ type: 'ok', text: `Assessment ${assessmentId} marked as ${decision}.` });
    return { ok: true };
  };

  const handleRequestInspection = async (assessmentId) => {
    if (backendLive && isValidMongoObjectId(assessmentId)) {
      const res = await speedtwinApi.roadAudit.review(assessmentId, {
        status: 'INSPECTION_ASSIGNED',
      });
      if (!res.ok) {
        const err = res.error || 'Backend rejected inspection assignment.';
        setStatusMessage({ type: 'error', text: err });
        return { ok: false, error: err };
      }
    }
    updateCorridorAssessments((list) =>
      list.map((a) => (a.id === assessmentId ? { ...a, status: 'PENDING_INSPECTION' } : a))
    );
    setStatusMessage({
      type: 'info',
      text: `Field inspection assigned for assessment ${assessmentId}.`,
    });
    return { ok: true };
  };

  const handleCreateAssessment = async (e) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setFormSubmitting(true);
    setStatusMessage(null);

    const payload = {
      corridorId: corridor.id,
      corridorCode: corridor.code,
      segmentNumber: Number(formSegmentNum) || 1,
      title: formTitle.trim(),
      alignmentSummary: formAlignment.trim() || 'Field engineering alignment assessment queued',
      widthShoulderEvidence: formWidthNote.trim() || 'Pending physical tape measurement',
    };

    if (backendLive) {
      const targetSeg =
        analytics.segments.find((s) => s.segmentNumber === Number(formSegmentNum)) ||
        activeSegment ||
        analytics.segments[0];
      if (!targetSeg || !isValidMongoObjectId(targetSeg.id)) {
        setFormSubmitting(false);
        setStatusMessage({
          type: 'error',
          text: 'Select a valid corridor segment to generate a RoadAudit assessment.',
        });
        return;
      }
      const res = await speedtwinApi.roadAudit.createForSegment(targetSeg.id, true);
      setFormSubmitting(false);
      if (!res.ok) {
        setStatusMessage({
          type: 'error',
          text:
            res.error ||
            'Failed to generate RoadAudit assessment on backend (sign in as Engineer if required).',
        });
        return;
      }
      if (res.data?.elevation) {
        setLiveElevationBySeg((prev) => ({ ...prev, [targetSeg.id]: res.data.elevation }));
      }
      const a = res.data?.assessment || {};
      const created = {
        id: String(a._id || `live-ra-${Date.now()}`),
        corridorId: corridor.id,
        corridorCode: corridor.code,
        segmentId: targetSeg.id,
        segmentNumber: targetSeg.segmentNumber,
        title: formTitle.trim() || `${a.segmentCode || targetSeg.segmentCode} Design Assessment`,
        status: 'IN_REVIEW',
        createdAt: a.evaluatedAt || new Date().toISOString(),
        createdBy: auth.user?.name || 'SpeedTwin RoadAudit Engine',
        curvatureDegPer100m: targetSeg.curvatureDeg ?? 0,
        alignmentSummary:
          formAlignment.trim() ||
          `${a.curveClassification || 'TANGENT'} · ${a.junctionClassification || 'NONE'}`,
        junctionCount: targetSeg.junctionDensity || 0,
        narrowingEvidence: (a.identifiedConcerns || [])[0] || 'Screened from real OSM geometry',
        estimatedTerrainGradientPct: res.data?.elevation?.estimatedGradePct ?? null,
        widthShoulderEvidence:
          formWidthNote.trim() ||
          (a.missingInfrastructureData || []).join(', ') ||
          'Pending field verification',
        evidenceGaps: a.missingInfrastructureData || [
          'Physical width/shoulder tape verification pending',
        ],
        recommendedImprovements: (a.candidateEngineeringTreatments || []).map(
          (t) => t.name || t.treatmentId
        ),
        provenance: 'CONNECTED_BACKEND',
      };
      updateCorridorAssessments((list) => [created, ...list.filter((x) => x.id !== created.id)]);
      setStatusMessage({
        type: 'ok',
        text: `Persisted RoadDesignAssessment (${created.id}) with SRTM elevation proxy (${res.data?.elevation?.available ? `${res.data.elevation.estimatedGradePct}%` : 'unavailable'}).`,
      });
    } else {
      const previewCreated = {
        ...payload,
        id: `preview-ra-draft-${Date.now()}`,
        status: 'DRAFT',
        createdAt: new Date().toISOString(),
        createdBy: 'Local Preview Draft (Not Persisted)',
        curvatureDegPer100m: activeSegment?.curvatureDeg ?? 0,
        junctionCount: 1,
        narrowingEvidence: 'Pending physical field survey',
        estimatedTerrainGradientPct: terrainProxyGradientPct,
        evidenceGaps: ['Field survey measurements required before engineering sign-off'],
        recommendedImprovements: ['Conduct site inspection and upload verified measurements'],
        provenance: 'UI_PREVIEW_DEMO',
      };
      updateCorridorAssessments((list) => [previewCreated, ...list]);
      setFormSubmitting(false);
      setStatusMessage({
        type: 'info',
        text: 'Added local preview draft. Connect backend API to persist RoadAudit records.',
      });
    }

    setFormTitle('');
    setFormAlignment('');
    setFormWidthNote('');
    setShowCreateForm(false);
  };

  const handleSurveyFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const extValid = ALLOWED_SURVEY_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    const mimeValid = !file.type || ALLOWED_SURVEY_MIMES.includes(file.type);

    if (!extValid || !mimeValid) {
      setUploadNote({
        type: 'error',
        text: 'Unsupported file format. Upload survey evidence in CSV, GeoJSON, JPEG, PNG, or WebP format.',
      });
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setUploadNote({ type: 'error', text: 'File exceeds the 5 MB survey upload limit.' });
      e.target.value = '';
      return;
    }

    if (backendLive && isValidMongoObjectId(corridor.id)) {
      const isImageFile = ['.jpg', '.jpeg', '.png', '.webp'].some((ext) =>
        lowerName.endsWith(ext)
      );
      if (!isImageFile) {
        setUploadNote({
          type: 'error',
          text: 'Live RoadAudit survey upload accepts road photographs (JPEG, PNG, WebP).',
        });
        e.target.value = '';
        return;
      }
      const fd = new FormData();
      fd.append('image', file);
      fd.append('corridorId', corridor.id);
      if (activeSegment && isValidMongoObjectId(activeSegment.id)) {
        fd.append('segmentId', activeSegment.id);
      }
      fd.append('notes', `Field RoadAudit upload: ${file.name}`);
      const res = await speedtwinApi.roadAudit.uploadEvidence(fd);
      if (!res.ok) {
        setUploadNote({
          type: 'error',
          text: res.error || 'Survey upload failed on backend (sign in as Engineer if required).',
        });
      } else {
        setUploadNote({
          type: 'ok',
          text: `Uploaded ${file.name} to backend RoadAudit store (${res.data?.survey?.surveyCode || 'saved'}).`,
        });
      }
    } else {
      setUploadNote({
        type: 'info',
        text: `Validated ${file.name} (${(file.size / 1024).toFixed(1)} KB) locally. Live upload persists when backend is connected.`,
      });
    }
    e.target.value = '';
  };

  const handleRunBackendSimulation = async () => {
    if (!backendLive || !activeSegment || !isValidMongoObjectId(activeSegment.id)) return;
    setSimulating(true);
    const res = await speedtwinApi.roadAudit.simulate({
      segmentId: activeSegment.id,
      name:
        HYPOTHETICAL_TREATMENTS.find((t) => t.id === selectedTreatmentId)?.label ||
        'Proposed Rural Safety Upgrade',
      proposedModifications: { medianAvailable: 'YES', pavedShoulder: 'YES' },
    });
    setSimulating(false);
    if (res.ok && res.data) {
      setLiveSimResult(res.data);
    }
  };

  const openDeficiencyPanel = (kind) => {
    if (!activeSegment) return;
    const isGaps = kind === 'gaps';
    openDetailPanel({
      id: `roadaudit-${kind}-${activeSegment.id}`,
      eyebrow: `RoadAudit · Segment ${activeSegment.segmentNumber}`,
      title: isGaps ? 'Cross-Section Evidence Gaps' : 'Field Engineering Survey Protocol',
      subtitle: `${activeSegment.roadContext} · ${activeSegment.startKm.toFixed(2)}–${activeSegment.endKm.toFixed(2)} km`,
      tone: isGaps ? 'amber' : 'rose',
      content: isGaps ? (
        <div className="space-y-3.5 text-[13.5px] leading-relaxed text-[#6E4458]">
          <p>
            OpenStreetMap supplies centreline alignment ({activeSegment.curvatureDeg}°) and junction
            connectivity, while physical cross-section dimensions remain unrecorded until site
            survey measurements are logged.
          </p>
          <ul className="divide-y divide-[#E3A7AF]/45 border-t border-[#E3A7AF]/45">
            {[
              {
                label: 'Carriageway & Paved Shoulder Width',
                detail: 'Requires physical tape or laser measurement across culverts and curve approaches.',
              },
              {
                label: 'Curve Approach Stopping Sight Distance',
                detail: 'Not tape-verified; roadside foliage or compound walls may occlude line of sight.',
              },
              {
                label: 'Superelevation & Clear-Zone Margin',
                detail: 'Cross-fall camber and unforgiving roadside hazards (poles, culvert headwalls, trees) require field inspection.',
              },
            ].map((item) => (
              <li key={item.label} className="py-3">
                <div className="font-semibold text-[#92400E]">{item.label}</div>
                <div className="mt-0.5 text-[12.5px] text-[#6E4458]">{item.detail}</div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ol className="space-y-3 text-[13.5px] leading-relaxed text-[#6E4458] list-decimal pl-4">
          <li>Confirm effective carriageway and usable shoulder width at culverts and rural junctions.</li>
          <li>Audit IRC:67 curve chevron visibility, advance warning signs, and speed transition spacing.</li>
          <li>Capture still photographs or GeoJSON/CSV measurements and upload via Survey Evidence.</li>
          <li>Route completed design record to an authorised Engineer or Reviewer for formal sign-off.</li>
        </ol>
      ),
      footer: (
        <LocateMapButton
          active
          label={`Locate Segment ${activeSegment.segmentNumber} on Map`}
          className="w-full justify-center"
          onClick={() => handleLocateSegment(activeSegment)}
        />
      ),
    });
  };

  const openRegisterSheet = () => {
    openDetailPanel({
      id: `roadaudit-register-${corridor.id}`,
      eyebrow: `RoadAudit · ${corridor.code}`,
      title: 'Assessment Register & Field Review',
      subtitle: `${assessments.length} assessment record(s) · Server-side RBAC enforced for approvals`,
      tone: 'rose',
      wide: true,
      content: (
        <RoadAuditRegisterSheet
          key={`${corridor.id}-${assessments.length}`}
          initialAssessments={assessments}
          corridorCode={corridor.code}
          canReview={canReview}
          loadingAssessments={loadingAssessments}
          onOpenAuth={() => setAuthModalOpen(true)}
          onLocateSegmentNum={(segNum, title) => handleLocateSegment(segNum, title)}
          onReviewDecision={handleReviewDecision}
          onRequestInspection={handleRequestInspection}
        />
      ),
    });
  };

  const openGovernancePanel = () => {
    openDetailPanel({
      id: 'roadaudit-governance',
      eyebrow: 'RoadAudit · Governance & Limits',
      title: 'Terrain Proxy & Approval Governance',
      subtitle: 'DEM elevation boundaries and server-side RBAC enforcement',
      tone: 'rose',
      content: (
        <div className="space-y-4 text-[13.5px] leading-relaxed text-[#6E4458]">
          <div className="flex items-start gap-2.5 border-b border-[#E3A7AF]/45 pb-4">
            <Mountain className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
            <div>
              <strong className="text-[#452637]">DEM Terrain Proxy Disclosure:</strong> Elevation and
              longitudinal gradient values are coarse digital elevation proxies from open geospatial
              datasets. They never substitute for physical clinometer, total-station, or tape
              measurements.
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#B83F59]" />
            <div>
              <strong className="text-[#452637]">Server-Side Role Enforcement:</strong> Approval and
              rejection actions are restricted to authenticated Engineer or Reviewer accounts and
              are authoritatively validated by backend Bearer JWT role checks.
            </div>
          </div>
        </div>
      ),
    });
  };

  const baselineOpSpeed = activeSegment?.operatingSpeedKmh ?? null;
  const indicativeAfterSpeed =
    baselineOpSpeed !== null
      ? Math.max(25, baselineOpSpeed + selectedTreatment.indicativeOperatingSpeedDeltaKmh)
      : null;

  return (
    <div className="space-y-8">
      {/* 1. Unboxed Architectural Drawing Board Toolbar */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-[#B83F59]">
                RoadAudit · Civil Cross-Section Blueprint
              </span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="font-editorial text-[24px] sm:text-[27px] font-semibold text-[#452637] leading-tight">
              {activeSegment
                ? `Segment ${activeSegment.segmentNumber} · ${activeSegment.roadContext}`
                : `Geometry Audit · ${corridor.code}`}
            </h2>
            {activeSegment && (
              <p className="font-mono text-[12.5px] text-[#8F6074] tabular-nums">
                {activeSegment.startKm.toFixed(2)}–{activeSegment.endKm.toFixed(2)} km · Curve{' '}
                {activeSegment.curvatureDeg ?? 0}° · Click any roadway element on the blueprint to inspect
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeSegment && (
              <>
                <select
                  aria-label="Select segment for geometry audit"
                  value={activeSegment.id}
                  onChange={(e) => setAnalyticsSelectedSegment(e.target.value, { focusMap: false })}
                  className="st-focus-ring rounded-[9px] border border-[#D9A7B0] bg-[#FFFDFB] px-2.5 py-1.5 text-[12.5px] font-medium text-[#452637] cursor-pointer"
                >
                  {analytics.segments.slice(0, 40).map((s) => (
                    <option key={s.id} value={s.id}>
                      Seg {s.segmentNumber} · {s.roadContext}
                    </option>
                  ))}
                </select>

                <SegmentNavArrows
                  disablePrev={activeSegIdx <= 0}
                  disableNext={activeSegIdx < 0 || activeSegIdx >= analytics.segments.length - 1}
                  onPrev={() =>
                    activeSegIdx > 0 &&
                    setAnalyticsSelectedSegment(analytics.segments[activeSegIdx - 1].id, {
                      focusMap: false,
                    })
                  }
                  onNext={() =>
                    activeSegIdx >= 0 &&
                    activeSegIdx < analytics.segments.length - 1 &&
                    setAnalyticsSelectedSegment(analytics.segments[activeSegIdx + 1].id, {
                      focusMap: false,
                    })
                  }
                />

                <LocateMapButton
                  compact
                  label="Locate"
                  onClick={() => handleLocateSegment(activeSegment)}
                />
              </>
            )}

            <UploadEvidenceButton
              label="Survey File"
              accept=".csv,.geojson,.json,image/jpeg,image/png,image/webp"
              onChange={handleSurveyFileChange}
            />

            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-[9px] bg-[#B83F59] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#FFFDFB] hover:bg-[#9E324A] cursor-pointer"
            >
              {showCreateForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{showCreateForm ? 'Close' : 'New Assessment'}</span>
            </button>
          </div>
        </div>

        {(statusMessage || uploadNote) && (
          <div className="space-y-1 text-[13px]">
            {statusMessage && (
              <p
                className={
                  statusMessage.type === 'error'
                    ? 'text-[#D12E47] font-medium'
                    : statusMessage.type === 'ok'
                      ? 'text-[#0E7A56] font-medium'
                      : 'text-[#0284C7] font-medium'
                }
              >
                {statusMessage.text}
              </p>
            )}
            {uploadNote && (
              <p
                className={
                  uploadNote.type === 'error'
                    ? 'text-[#D12E47] font-medium'
                    : 'text-[#0E7A56] font-medium'
                }
              >
                {uploadNote.text}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Optional On-Demand Assessment Creation Sheet */}
      <AnimatePresence>
        {showCreateForm && (
          <motion.form
            initial={reducedMotion ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: MOTION_EASE.gentle }}
            onSubmit={handleCreateAssessment}
            className="rounded-[16px] border border-[#B83F59]/55 bg-[#FFFDFB] p-5 space-y-4 shadow-[0_12px_28px_rgba(69,38,55,0.08)]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E3A7AF]/50 pb-3">
              <div>
                <h3 className="font-editorial text-[19px] font-semibold text-[#452637]">
                  New Road Design Assessment · {corridor.code}
                </h3>
                <p className="text-[12.5px] text-[#6E4458]">
                  {backendLive
                    ? 'Persists directly via POST /api/v9/roadaudit/assessments/:segmentId'
                    : 'Saves as a local engineering preview draft in this session'}
                </p>
              </div>
              <CloseInstrumentButton
                ariaLabel="Cancel assessment creation"
                onClick={() => setShowCreateForm(false)}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label className="block text-[12px] font-semibold text-[#452637] mb-1">
                  Assessment Title
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g., Curve narrowing & culvert shoulder review at Km 6.4"
                  className="st-focus-ring w-full rounded-[9px] border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 text-[13.5px] text-[#452637] placeholder-[#9A687A]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-[#452637] mb-1">
                  Segment Number
                </label>
                <input
                  type="number"
                  min={1}
                  max={analytics.segments.length}
                  value={formSegmentNum}
                  onChange={(e) => setFormSegmentNum(e.target.value)}
                  className="st-focus-ring w-full rounded-[9px] border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 font-mono text-[13.5px] text-[#452637] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-[#452637] mb-1">
                  Alignment Observation
                </label>
                <input
                  type="text"
                  value={formAlignment}
                  onChange={(e) => setFormAlignment(e.target.value)}
                  placeholder="e.g., Blind T-junction after reverse curve"
                  className="st-focus-ring w-full rounded-[9px] border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 text-[13.5px] text-[#452637] placeholder-[#9A687A]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[12px] font-semibold text-[#452637] mb-1">
                  Width / Shoulder Evidence
                </label>
                <input
                  type="text"
                  value={formWidthNote}
                  onChange={(e) => setFormWidthNote(e.target.value)}
                  placeholder="e.g., Unpaved 1.1 m verge, field tape verification needed"
                  className="st-focus-ring w-full rounded-[9px] border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 text-[13.5px] text-[#452637] placeholder-[#9A687A]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="rounded-[9px] border border-[#E3A7AF] bg-[#FFFDFB] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#6E4458] hover:text-[#452637] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={formSubmitting}
                className="rounded-[9px] bg-[#B83F59] px-4 py-1.5 text-[12.5px] font-semibold text-[#FFFDFB] hover:bg-[#9E324A] disabled:opacity-50 cursor-pointer"
              >
                {formSubmitting ? 'Saving…' : 'Save Assessment'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* 2. Dominant Centerpiece: Interactive Full-Width Engineering Cross-Section Drawing Board */}
      {activeSegment && (
        <section aria-label="Interactive engineering cross-section drawing board">
          <RoadCrossSectionDiagram
            curvatureDeg={activeSegment.curvatureDeg ?? 0}
            terrainProxyGradientPct={terrainProxyGradientPct}
            roadContext={activeSegment.roadContext}
            widthMeasured={false}
            junctionDensity={activeSegment.junctionDensity ?? 0}
          />
        </section>
      )}

      {/* 3. Unboxed Hypothetical Before-and-After Treatment Visualiser */}
      {activeSegment && (
        <section className="border-t border-[#E3A7AF]/60 pt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-editorial text-[20px] font-semibold text-[#452637]">
                Hypothetical Treatment Effect
              </h3>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.05em] text-[#B45309]">
                Indicative Only
              </span>
            </div>

            <label className="block">
              <span className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[#8F6074]">
                Candidate Civil / Signage Package
              </span>
              <select
                aria-label="Choose hypothetical engineering scenario"
                value={selectedTreatmentId}
                onChange={(e) => {
                  setSelectedTreatmentId(e.target.value);
                  setLiveSimResult(null);
                }}
                className="st-focus-ring mt-1.5 w-full rounded-[9px] border border-[#D9A7B0] bg-[#FFFDFB] px-3 py-2 text-[13px] font-medium text-[#452637] cursor-pointer"
              >
                {HYPOTHETICAL_TREATMENTS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <p className="text-[13px] leading-relaxed text-[#6E4458]">
              {selectedTreatment.indicativeSightMarginNote}{' '}
              <span className="text-[#8F6074]">({selectedTreatment.estimatedScope}).</span>
            </p>

            {backendLive && isValidMongoObjectId(activeSegment.id) && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={simulating}
                  onClick={handleRunBackendSimulation}
                  className="st-interactive rounded-[9px] border border-[#0284C7]/45 bg-[#F0F9FF] px-3 py-1.5 text-[12px] font-semibold text-[#0284C7] hover:bg-[#E0F2FE] disabled:opacity-50 cursor-pointer"
                >
                  {simulating ? 'Simulating…' : 'Run Backend Design Simulation'}
                </button>
                {liveSimResult?.scenario?.scenarioCode && (
                  <span className="font-mono text-[12px] text-[#B83F59]">
                    {liveSimResult.scenario.scenarioCode} · Δ{' '}
                    {liveSimResult.evaluation?.deltas?.safetyPriorityScoreDelta ?? '0'}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 lg:border-l lg:border-[#E3A7AF]/55 lg:pl-7 space-y-4 tabular-nums">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[#8F6074]">
                  Before (Baseline V85)
                </div>
                <div className="mt-1 font-mono text-[28px] font-semibold leading-none text-[#0284C7]">
                  {baselineOpSpeed !== null ? baselineOpSpeed : '—'}
                  <span className="ml-1 text-[13px] font-normal text-[#8F6074]">km/h</span>
                </div>
              </div>

              <div className="flex flex-col items-center text-[#B83F59]">
                <ArrowRight className="h-5 w-5" />
                <span className="font-mono text-[12.5px] font-semibold">
                  {selectedTreatment.indicativeOperatingSpeedDeltaKmh} km/h
                </span>
              </div>

              <div className="text-right">
                <div className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[#0E7A56]">
                  Hypothetical After
                </div>
                <div className="mt-1 font-mono text-[28px] font-semibold leading-none text-[#0E7A56]">
                  {indicativeAfterSpeed !== null ? `~${indicativeAfterSpeed}` : '—'}
                  <span className="ml-1 text-[13px] font-normal text-[#8F6074]">km/h</span>
                </div>
              </div>
            </div>

            {baselineOpSpeed !== null && indicativeAfterSpeed !== null && (
              <div className="space-y-2.5">
                <div className="h-2.5 w-full rounded-[3px] bg-[#F1E2E5] overflow-hidden">
                  <div
                    className="h-full rounded-[3px] bg-[#0284C7]"
                    style={{ width: `${Math.min(100, baselineOpSpeed)}%` }}
                  />
                </div>
                <div className="h-2.5 w-full rounded-[3px] bg-[#F1E2E5] overflow-hidden">
                  <div
                    className="h-full rounded-[3px] bg-[#0E7A56] transition-all duration-300"
                    style={{ width: `${Math.min(100, indicativeAfterSpeed)}%` }}
                  />
                </div>
              </div>
            )}

            <p className="flex items-start gap-2 text-[12px] text-[#8A5A19]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]" />
              <span>
                Indicative screening estimate only — does not establish verified crash reduction
                without post-treatment field survey.
              </span>
            </p>
          </div>
        </section>
      )}

      {/* 4. Secondary Registers & Governance Shifted to Hanging Engineering Tabs */}
      <section
        aria-label="RoadAudit reference and review sheets"
        className="border-t border-[#E3A7AF]/60 pt-5 flex flex-wrap items-center gap-3"
      >
        <HangingDetailTab
          title="Evidence Gaps"
          meta="3 unmeasured"
          tone="amber"
          active={activeSegment && detailPanel?.id === `roadaudit-gaps-${activeSegment.id}`}
          onClick={() => openDeficiencyPanel('gaps')}
        />
        <HangingDetailTab
          title="Engineering Checks"
          meta="4 steps"
          active={activeSegment && detailPanel?.id === `roadaudit-checks-${activeSegment.id}`}
          onClick={() => openDeficiencyPanel('checks')}
        />
        <HangingDetailTab
          title="Assessment Register & Review"
          meta={`${assessments.length} records`}
          active={detailPanel?.id === `roadaudit-register-${corridor.id}`}
          onClick={openRegisterSheet}
        />
        <HangingDetailTab
          title="Terrain Proxy & Governance"
          active={detailPanel?.id === 'roadaudit-governance'}
          onClick={openGovernancePanel}
        />
      </section>
    </div>
  );
}
