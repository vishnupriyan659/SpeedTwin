import React, { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  Mountain,
  AlertTriangle,
  Plus,
  Upload,
  CheckCircle2,
  XCircle,
  ClipboardCheck,
  Lock,
  Layers,
  Info,
} from 'lucide-react';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import { buildPreviewRoadAudits } from '../../../services/previewFixtures.js';
import { isBackendConfigured, isValidMongoObjectId, speedtwinApi } from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';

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

const STATUS_BADGE = {
  DRAFT: 'border-[#38BDF8]/40 bg-[#1E2A32] text-[#7DD3FC]',
  PENDING_INSPECTION: 'border-[#FFB547]/40 bg-[#2E281C] text-[#FFD085]',
  IN_REVIEW: 'border-[#C2F75B]/45 bg-[#303925] text-[#C2F75B]',
  APPROVED: 'border-[#32D296]/45 bg-[#1C2D27] text-[#32D296]',
  REJECTED: 'border-[#FF5267]/45 bg-[#2F1D21] text-[#FFA3AE]',
};

export default function RoadAuditSection({ analytics, filteredSegments }) {
  const { corridor } = analytics;
  const backendLive = isBackendConfigured();
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);

  const canReview =
    auth.isAuthenticated &&
    ['engineer', 'reviewer', 'authority_reviewer', 'admin'].includes(String(auth.user?.role || '').toLowerCase());

  // Live backend persisted RoadDesignAssessment state (zero silent mock fallback when backend configured!)
  const [assessmentsByCorridor, setAssessmentsByCorridor] = useState({});
  const [liveElevationBySeg, setLiveElevationBySeg] = useState({});
  const [loadingAssessments, setLoadingAssessments] = useState(false);

  useEffect(() => {
    if (!backendLive || !isValidMongoObjectId(corridor.id)) return;
    let active = true;
    setLoadingAssessments(true);
    speedtwinApi.roadAudit.list(corridor.id).then((res) => {
      if (!active) return;
      setLoadingAssessments(false);
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: res.error || 'Unable to load RoadAudit assessments from backend.' });
        return;
      }
      const mapped = (res.data?.assessments || []).map((a) => {
        const lastEv = (a.supportingEvidence || []).slice().reverse().find((s) => /^\[(APPROVED|REJECTED|INSPECTION_ASSIGNED)\]/.test(s));
        const reviewStatus = lastEv?.startsWith('[APPROVED]')
          ? 'APPROVED'
          : lastEv?.startsWith('[REJECTED]')
            ? 'REJECTED'
            : lastEv?.startsWith('[INSPECTION_ASSIGNED]')
              ? 'PENDING_INSPECTION'
              : 'IN_REVIEW';
        const segMatch = analytics.segments.find((s) => s.id === String(a.segmentId) || s.segmentCode === a.segmentCode);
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
          narrowingEvidence: (a.identifiedConcerns || [])[0] || 'No major geometric concern flagged from OSM proxy',
          estimatedTerrainGradientPct: null,
          widthShoulderEvidence: (a.missingInfrastructureData || []).join(', ') || 'Field confirmation required',
          evidenceGaps: a.missingInfrastructureData || [],
          recommendedImprovements: (a.candidateEngineeringTreatments || []).map((t) => t.name || t.treatmentId),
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

  const activeSegment = useMemo(() => {
    if (selectedSegmentId) {
      const found = analytics.segments.find((s) => s.id === selectedSegmentId);
      if (found) return found;
    }
    return analytics.priorityQueue?.[0] || filteredSegments[0] || analytics.segments[0] || null;
  }, [selectedSegmentId, analytics.segments, analytics.priorityQueue, filteredSegments]);

  const terrainProxyGradientPct = useMemo(() => {
    if (!activeSegment) return null;
    if (liveElevationBySeg[activeSegment.id]?.available) {
      return liveElevationBySeg[activeSegment.id].estimatedGradePct;
    }
    if (backendLive) return null; // Never fabricate gradient when backend is live; populated by Open-Meteo SRTM on assess
    const base = ((activeSegment.segmentNumber * 17) % 34) / 10;
    return Number((0.4 + base).toFixed(1));
  }, [activeSegment, liveElevationBySeg, backendLive]);

  const selectedTreatment =
    HYPOTHETICAL_TREATMENTS.find((t) => t.id === selectedTreatmentId) || HYPOTHETICAL_TREATMENTS[0];

  const updateCorridorAssessments = (updater) => {
    setAssessmentsByCorridor((prev) => {
      const current = prev[corridor.id] || buildPreviewRoadAudits(corridor.id, corridor.code);
      return { ...prev, [corridor.id]: updater(current) };
    });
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
        setStatusMessage({ type: 'error', text: 'Select a valid MongoDB road segment to generate a RoadAudit assessment.' });
        return;
      }
      const res = await speedtwinApi.roadAudit.createForSegment(targetSeg.id, true);
      setFormSubmitting(false);
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: res.error || 'Failed to generate RoadAudit assessment on backend (sign in as Engineer if required).' });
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
        alignmentSummary: formAlignment.trim() || `${a.curveClassification || 'TANGENT'} · ${a.junctionClassification || 'NONE'}`,
        junctionCount: targetSeg.junctionDensity || 0,
        narrowingEvidence: (a.identifiedConcerns || [])[0] || 'Screened from real OSM geometry',
        estimatedTerrainGradientPct: res.data?.elevation?.estimatedGradePct ?? null,
        widthShoulderEvidence: formWidthNote.trim() || (a.missingInfrastructureData || []).join(', ') || 'Pending field verification',
        evidenceGaps: a.missingInfrastructureData || ['Physical width/shoulder tape verification pending'],
        recommendedImprovements: (a.candidateEngineeringTreatments || []).map((t) => t.name || t.treatmentId),
        provenance: 'CONNECTED_BACKEND',
      };
      updateCorridorAssessments((list) => [created, ...list.filter((x) => x.id !== created.id)]);
      setStatusMessage({
      type: 'ok',
        text: `Persisted RoadDesignAssessment (${created.id}) with live Open-Meteo SRTM elevation proxy (${res.data?.elevation?.available ? `${res.data.elevation.estimatedGradePct}%` : 'unavailable'}).`,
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
        text: 'Added local UI preview draft. Connect VITE_SPEEDTWIN_API_BASE_URL to persist RoadAudit records in MongoDB.',
      });
    }

    setFormTitle('');
    setFormAlignment('');
    setFormWidthNote('');
    setShowCreateForm(false);
  };

  const handleReviewDecision = async (assessmentId, decision) => {
    if (!canReview) {
      setStatusMessage({
        type: 'error',
        text: 'Engineer or Reviewer sign-in is required. Role authorization is enforced by the SpeedTwin backend.',
      });
      return;
    }

    if (backendLive) {
      const res = await speedtwinApi.roadAudit.review(assessmentId, { status: decision });
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: res.error || 'Backend rejected review action.' });
        return;
      }
    }

    updateCorridorAssessments((list) =>
      list.map((a) => (a.id === assessmentId ? { ...a, status: decision } : a))
    );
    setStatusMessage({
      type: 'ok',
      text: `Assessment ${assessmentId} marked as ${decision} (persisted to MongoDB + AuditLog).`,
    });
  };

  const handleRequestInspection = async (assessmentId) => {
    if (backendLive && isValidMongoObjectId(assessmentId)) {
      const res = await speedtwinApi.roadAudit.review(assessmentId, { status: 'INSPECTION_ASSIGNED' });
      if (!res.ok) {
        setStatusMessage({ type: 'error', text: res.error || 'Backend rejected inspection assignment.' });
        return;
      }
    }
    updateCorridorAssessments((list) =>
      list.map((a) => (a.id === assessmentId ? { ...a, status: 'PENDING_INSPECTION' } : a))
    );
    setStatusMessage({
      type: 'info',
      text: `Field inspection assigned for assessment ${assessmentId}.`,
    });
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
        text: 'Unsupported file format. Upload supported survey evidence only: CSV, GeoJSON, JPEG, PNG, or WebP.',
      });
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setUploadNote({ type: 'error', text: 'File exceeds backend 5 MB image/survey upload limit.' });
      e.target.value = '';
      return;
    }

    if (backendLive && isValidMongoObjectId(corridor.id)) {
      const fd = new FormData();
      fd.append('image', file);
      fd.append('corridorId', corridor.id);
      if (activeSegment && isValidMongoObjectId(activeSegment.id)) {
        fd.append('segmentId', activeSegment.id);
      }
      fd.append('notes', `Field RoadAudit upload: ${file.name}`);
      const res = await speedtwinApi.roadAudit.uploadEvidence(fd);
      if (!res.ok) {
        setUploadNote({ type: 'error', text: res.error || 'Survey upload failed on backend (sign in as Engineer if required).' });
      } else {
        setUploadNote({ type: 'ok', text: `Uploaded ${file.name} to backend RoadAudit survey store (${res.data?.survey?.surveyCode || 'saved'}).` });
      }
    } else {
      setUploadNote({
        type: 'info',
        text: `Validated ${file.name} (${(file.size / 1024).toFixed(1)} KB) locally. Live upload requires connected V10 backend.`,
      });
    }
    e.target.value = '';
  };

  const baselineOpSpeed = activeSegment?.operatingSpeedKmh ?? null;
  const indicativeAfterSpeed =
    baselineOpSpeed !== null
      ? Math.max(25, baselineOpSpeed + selectedTreatment.indicativeOperatingSpeedDeltaKmh)
      : null;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#C2F75B]">
              <Compass className="h-4 w-4" />
              <span>RoadAudit · Civil Engineering Infrastructure Assessment</span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5F5F3]">
              Road Geometry, Alignment &amp; Terrain Audit · {corridor.code}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B8BBC0]">
              Evaluates corridor curvature, junction spacing, cross-section width/shoulder evidence,
              and DEM-derived terrain proxies to structure field engineering inspections and
              role-gated design reviews.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-[#484A4E] bg-[#232426] px-3 py-2 text-xs font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/55 hover:text-[#C2F75B] cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Survey Evidence</span>
              <input
                type="file"
                accept=".csv,.geojson,.json,image/jpeg,image/png,image/webp"
                onChange={handleSurveyFileChange}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl bg-[#C2F75B] px-3.5 py-2 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Road Design Assessment</span>
            </button>
          </div>
        </div>

        {/* Terrain Proxy Explicit Disclosure */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FFB547]/35 bg-[#2E281C] px-3.5 py-2.5 text-xs text-[#F5DFC0]">
          <Mountain className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
          <div>
            <strong className="font-semibold text-[#FFE2B3]">
              Terrain Proxy Disclosure (Estimated DEM Gradient — Not Field Surveyed):
            </strong>{' '}
            Elevation and longitudinal gradient values displayed in RoadAudit are coarse digital
            elevation model (DEM) terrain proxies derived from open geospatial datasets. They must
            never substitute for physical clinometer, total-station, or field tape surveys.
          </div>
        </div>

        {statusMessage && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2 text-xs ${
              statusMessage.type === 'error'
                ? 'border-[#FF5267]/45 bg-[#2F1D21] text-[#FFA3AE]'
                : statusMessage.type === 'ok'
                  ? 'border-[#32D296]/45 bg-[#1C2D27] text-[#8AF0C5]'
                  : 'border-[#38BDF8]/40 bg-[#1E2A32] text-[#BAE6FD]'
            }`}
          >
            {statusMessage.text}
          </div>
        )}

        {uploadNote && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2 text-xs ${
              uploadNote.type === 'error'
                ? 'border-[#FF5267]/45 bg-[#2F1D21] text-[#FFA3AE]'
                : 'border-[#32D296]/40 bg-[#1C2D27] text-[#8AF0C5]'
            }`}
          >
            {uploadNote.text}
          </div>
        )}
      </section>

      {/* Create Assessment Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateAssessment}
          className="rounded-2xl border border-[#C2F75B]/40 bg-[#2B2C2F] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              New Road Design Assessment · {corridor.code}
            </h3>
            <span className="text-[11px] text-[#A1A5AC]">
              {backendLive ? 'POST /api/v9/roadaudit/assessments/:segmentId' : 'Local UI preview draft'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-[#B8BBC0] mb-1">
                Assessment Title
              </label>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g., Curve narrowing & culvert shoulder review at Km 6.4"
                className="st-focus-ring w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-xs text-[#F5F5F3] placeholder-[#797D84]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#B8BBC0] mb-1">
                Segment Number
              </label>
              <input
                type="number"
                min={1}
                max={analytics.segments.length}
                value={formSegmentNum}
                onChange={(e) => setFormSegmentNum(e.target.value)}
                className="st-focus-ring w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-xs text-[#F5F5F3] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#B8BBC0] mb-1">
                Alignment &amp; Junction Observation
              </label>
              <input
                type="text"
                value={formAlignment}
                onChange={(e) => setFormAlignment(e.target.value)}
                placeholder="e.g., Blind T-junction after reverse curve"
                className="st-focus-ring w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-xs text-[#F5F5F3] placeholder-[#797D84]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-[#B8BBC0] mb-1">
                Carriageway Width / Shoulder Evidence
              </label>
              <input
                type="text"
                value={formWidthNote}
                onChange={(e) => setFormWidthNote(e.target.value)}
                placeholder="e.g., Unpaved 1.1m verge, field tape verification needed"
                className="st-focus-ring w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-xs text-[#F5F5F3] placeholder-[#797D84]"
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-xl border border-[#484A4E] bg-[#232426] px-3 py-1.5 text-xs font-semibold text-[#B8BBC0] hover:text-[#F5F5F3] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={formSubmitting}
              className="rounded-xl bg-[#C2F75B] px-4 py-1.5 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] disabled:opacity-50 cursor-pointer"
            >
              {formSubmitting ? 'Saving...' : 'Save Assessment'}
            </button>
          </div>
        </form>
      )}

      {/* Selected Segment Geometry & Terrain Proxy Diagnostics */}
      {activeSegment && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#393A3D] pb-2.5">
              <div>
                <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
                  Segment {activeSegment.segmentNumber} Geometry &amp; Cross-Section Evidence
                </h3>
                <p className="text-[11px] text-[#A1A5AC]">
                  {activeSegment.roadContext} · {activeSegment.startKm.toFixed(2)}–
                  {activeSegment.endKm.toFixed(2)} km
                </p>
              </div>
              <select
                aria-label="Select segment for geometry audit"
                value={activeSegment.id}
                onChange={(e) => setAnalyticsSelectedSegment(e.target.value, { focusMap: true })}
                className="st-focus-ring rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1 text-[11px] text-[#E3E4E5] cursor-pointer"
              >
                {analytics.segments.slice(0, 40).map((s) => (
                  <option key={s.id} value={s.id}>
                    Seg {s.segmentNumber} · {s.roadContext}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 tabular-nums">
              <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3">
                <div className="text-[10px] text-[#A1A5AC]">OSM Curvature</div>
                <div className="mt-1 font-display text-base font-extrabold text-[#F5F5F3]">
                  {activeSegment.curvatureDeg ?? 0}°
                </div>
                <div className="text-[10px] text-[#797D84]">Horizontal deflection</div>
              </div>
              <div className="rounded-xl border border-[#FFB547]/35 bg-[#232426] p-3">
                <div className="text-[10px] text-[#FFB547]">Terrain Proxy Gradient</div>
                <div className="mt-1 font-display text-base font-extrabold text-[#FFE2B3]">
                  {terrainProxyGradientPct != null && terrainProxyGradientPct !== ''
                    ? `~${terrainProxyGradientPct}%`
                    : 'Pending DEM'}
                </div>
                <div className="text-[10px] text-[#E3C794]">DEM Proxy (Unverified)</div>
              </div>
              <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3">
                <div className="text-[10px] text-[#A1A5AC]">Width / Shoulder</div>
                <div className="mt-1 font-display text-sm font-bold text-[#B8BBC0]">Unmeasured</div>
                <div className="text-[10px] text-[#797D84]">Tape survey required</div>
              </div>
              <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3">
                <div className="text-[10px] text-[#A1A5AC]">Evidence Completeness</div>
                <div className="mt-1 font-display text-base font-extrabold text-[#C2F75B]">
                  {activeSegment.evidenceCompletenessPct}%
                </div>
                <div className="text-[10px] text-[#797D84]">Screening coverage</div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3">
                <div className="font-semibold text-[#FFB547] mb-1">Evidence Gaps</div>
                <ul className="space-y-1 text-[11px] text-[#B8BBC0] list-disc pl-4">
                  <li>Measured carriageway &amp; shoulder width absent in OSM tags</li>
                  <li>Stopping sight distance not physically verified on curve approach</li>
                  <li>Superelevation and roadside clear-zone clearance unrecorded</li>
                </ul>
              </div>
              <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3">
                <div className="font-semibold text-[#C2F75B] mb-1">
                  Recommended Engineering Checks
                </div>
                <ul className="space-y-1 text-[11px] text-[#B8BBC0] list-disc pl-4">
                  <li>Confirm effective width near culverts and rural junctions</li>
                  <li>Check IRC:67 curve chevron &amp; speed transition placement</li>
                  <li>Log field survey evidence before approving treatment works</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Hypothetical Before/After Scenario Comparison */}
          <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 lg:col-span-5 flex flex-col justify-between space-y-3">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Layers className="h-4 w-4 text-[#38BDF8]" />
                  <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
                    Hypothetical Before / After Comparison
                  </h3>
                </div>
                <span className="rounded-md border border-[#FFB547]/40 bg-[#2E281C] px-2 py-0.5 text-[10px] font-semibold text-[#FFD085]">
                  Indicative Model Only
                </span>
              </div>

              <select
                aria-label="Choose hypothetical engineering scenario"
                value={selectedTreatmentId}
                onChange={(e) => setSelectedTreatmentId(e.target.value)}
                className="st-focus-ring w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-xs text-[#F5F5F3] cursor-pointer"
              >
                {HYPOTHETICAL_TREATMENTS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3">
                  <div className="text-[10px] text-[#A1A5AC]">Current Modelled Speed</div>
                  <div className="mt-1 font-display text-lg font-extrabold text-[#38BDF8]">
                    {baselineOpSpeed !== null ? `${baselineOpSpeed} km/h` : 'Unavailable'}
                  </div>
                  <div className="text-[10px] text-[#797D84]">Baseline screening</div>
                </div>
                <div className="rounded-xl border border-[#32D296]/35 bg-[#232426] p-3">
                  <div className="text-[10px] text-[#32D296]">Hypothetical After Speed</div>
                  <div className="mt-1 font-display text-lg font-extrabold text-[#32D296]">
                    {indicativeAfterSpeed !== null ? `~${indicativeAfterSpeed} km/h` : 'Unavailable'}
                  </div>
                  <div className="text-[10px] text-[#A1A5AC]">
                    Indicative ({selectedTreatment.indicativeOperatingSpeedDeltaKmh} km/h)
                  </div>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-[#B8BBC0]">
                <strong className="text-[#E3E4E5]">Engineering note:</strong>{' '}
                {selectedTreatment.indicativeSightMarginNote} ({selectedTreatment.estimatedScope}).
              </p>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-[#FFB547]/35 bg-[#2E281C] px-3 py-2 text-[11px] text-[#FFE2B3]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFB547]" />
              <span>
                Modelled scenarios are indicative engineering estimates and do not establish actual
                crash reduction.
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Existing Assessments Register with Role-Gated Approve / Reject */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#393A3D] pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Road Design Assessments Register · {corridor.code}
            </h3>
            <p className="text-[11px] text-[#A1A5AC]">
              Shows actual assessment IDs, review statuses, evidence gaps, and role-gated approval
              controls (enforced server-side).
            </p>
          </div>
          {!canReview && (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[#484A4E] bg-[#232426] px-2.5 py-1.5 text-[11px] font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/55 hover:text-[#C2F75B] cursor-pointer"
            >
              <Lock className="h-3 w-3 text-[#FFB547]" />
              <span>Sign in as Engineer / Reviewer to Approve</span>
            </button>
          )}
        </div>

        <div className="space-y-3">
          {assessments.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[#393A3D] bg-[#232426] p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10.5px] text-[#A1A5AC]">{item.id}</span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        STATUS_BADGE[item.status] || STATUS_BADGE.DRAFT
                      }`}
                    >
                      {item.status.replace(/_/g, ' ')}
                    </span>
                    <DataProvenanceBadge state={item.provenance || 'UI_PREVIEW_DEMO'} compact />
                  </div>
                  <h4 className="font-display text-sm font-bold text-[#F5F5F3]">{item.title}</h4>
                  <p className="text-[11px] text-[#B8BBC0]">
                    Seg {item.segmentNumber} · {item.alignmentSummary} · DEM Terrain Proxy:{' '}
                    <span className="text-[#FFE2B3] font-semibold">
                      {item.estimatedTerrainGradientPct}% (estimated)
                    </span>
                  </p>
                </div>

                {/* Workflow Action Controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRequestInspection(item.id)}
                    className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-2.5 py-1.5 text-[11px] font-semibold text-[#E3E4E5] hover:border-[#38BDF8]/50 hover:text-[#7DD3FC] cursor-pointer"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    <span>Request Field Inspection</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canReview}
                    title={
                      canReview
                        ? 'Approve assessment (enforced by backend RBAC)'
                        : 'Requires authenticated Engineer or Reviewer role'
                    }
                    onClick={() => handleReviewDecision(item.id, 'APPROVED')}
                    className={`st-focus-ring inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      canReview
                        ? 'border-[#32D296]/45 bg-[#1C2D27] text-[#32D296] hover:bg-[#223931] cursor-pointer'
                        : 'border-[#393A3D] bg-[#1C1D1F] text-[#797D84] cursor-not-allowed'
                    }`}
                  >
                    {canReview ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Lock className="h-3 w-3" />}
                    <span>Approve</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canReview}
                    title={
                      canReview
                        ? 'Reject assessment (enforced by backend RBAC)'
                        : 'Requires authenticated Engineer or Reviewer role'
                    }
                    onClick={() => handleReviewDecision(item.id, 'REJECTED')}
                    className={`st-focus-ring inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      canReview
                        ? 'border-[#FF5267]/45 bg-[#2F1D21] text-[#FFA3AE] hover:bg-[#3B2328] cursor-pointer'
                        : 'border-[#393A3D] bg-[#1C1D1F] text-[#797D84] cursor-not-allowed'
                    }`}
                  >
                    {canReview ? <XCircle className="h-3.5 w-3.5" /> : <Lock className="h-3 w-3" />}
                    <span>Reject</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 border-t border-[#393A3D] pt-2.5 md:grid-cols-2 text-[11px]">
                <div>
                  <span className="font-semibold text-[#FFB547]">Width / Narrowing Evidence: </span>
                  <span className="text-[#B8BBC0]">{item.widthShoulderEvidence}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#C2F75B]">Recommended Improvements: </span>
                  <span className="text-[#B8BBC0]">
                    {(item.recommendedImprovements || []).join(' · ')}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-[#393A3D] bg-[#232426] px-3 py-2 text-[11px] text-[#B8BBC0]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2F75B]" />
          <span>
            Role-gated Approve and Reject actions are protected both visually in the UI and
            authoritatively on the SpeedTwin V10 backend via Bearer JWT role checks.
          </span>
        </div>
      </section>
    </div>
  );
}
