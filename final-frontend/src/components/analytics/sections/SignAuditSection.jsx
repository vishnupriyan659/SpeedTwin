import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import { buildPreviewSignAuditInventory } from '../../../services/previewFixtures.js';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { useAnalyticsStudio } from '../AnalyticsContext.jsx';
import { RoadSignMiniSvg } from '../AnalyticsGraphics.jsx';
import {
  HangingDetailTab,
  InspectLensButton,
  LocateMapButton,
  UploadEvidenceButton,
  VerifyStampButton,
} from '../AnalyticsControls.jsx';

const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MANUAL_CONDITION_OPTIONS = [
  { id: 'GOOD', label: 'Good' },
  { id: 'FADED', label: 'Faded' },
  { id: 'DAMAGED', label: 'Damaged' },
  { id: 'OBSTRUCTED', label: 'Obstructed' },
  { id: 'MISSING', label: 'Missing' },
  { id: 'UNINSPECTED', label: 'Uninspected' },
];

function inferSignGlyph(expectedSignType = '') {
  const s = String(expectedSignType).toLowerCase();
  const numMatch = s.match(/\b(20|30|40|50|60|70|80|90|100)\b/);
  if (s.includes('speed') || numMatch) {
    return { kind: 'speed', value: numMatch ? numMatch[1] : '50' };
  }
  if (s.includes('school')) {
    return { kind: 'school', value: null };
  }
  if (s.includes('curve') || s.includes('bend') || s.includes('junction') || s.includes('crossing')) {
    return { kind: 'warning', value: null };
  }
  return { kind: 'unverified', value: null };
}

/**
 * Stateful Detail Sheet: Focused Sign Inspection & Physical Stamp Verification
 */
function SignInspectionSheet({
  initialRow,
  onConditionChange,
  onReviewAction,
  onLocate,
}) {
  const [condition, setCondition] = useState(initialRow.manualCondition);
  const [status, setStatus] = useState(initialRow.reviewStatus);
  const [notice, setNotice] = useState(null);
  const glyph = inferSignGlyph(initialRow.expectedSignType);

  const handleCondition = (next) => {
    setCondition(next);
    onConditionChange(initialRow.id, next);
    setNotice(`Field condition updated to ${next}.`);
  };

  const handleStamp = async (nextStatus) => {
    const res = await onReviewAction(initialRow.id, nextStatus);
    if (res?.ok) {
      setStatus(nextStatus);
      setNotice(`Record stamped ${nextStatus.replace(/_/g, ' ')}.`);
    } else if (res?.error) {
      setNotice(res.error);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3.5 border-b border-[#E3A7AF]/50 pb-4">
        <RoadSignMiniSvg kind={glyph.kind} value={glyph.value} size={46} />
        <div className="min-w-0">
          <div className="font-editorial text-[18px] font-semibold text-[#452637]">
            {initialRow.expectedSignType}
          </div>
          <div className="mt-0.5 font-mono text-[12px] text-[#8F6074] tabular-nums">
            Seg {initialRow.segmentNumber} · {initialRow.coord[1].toFixed(4)}, {initialRow.coord[0].toFixed(4)}
          </div>
          {initialRow.conflictAlert && (
            <div className="mt-1.5 flex items-start gap-1.5 text-[12.5px] font-medium text-[#B45309]">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{initialRow.conflictAlert}</span>
            </div>
          )}
        </div>
      </div>

      <dl className="divide-y divide-[#E3A7AF]/45 text-[13px] tabular-nums">
        <div className="flex items-baseline justify-between py-2">
          <dt className="text-[#8F6074]">Observed / OCR</dt>
          <dd className="font-medium text-[#452637] text-right">
            {initialRow.observedSignType || 'Not observed'}
          </dd>
        </div>
        <div className="flex items-baseline justify-between py-2">
          <dt className="text-[#8F6074]">OCR Digits / AI Confidence</dt>
          <dd className="font-mono text-[#452637]">
            {initialRow.ocrExtractedDigits ?? 'Unavail.'} ·{' '}
            {initialRow.aiConfidence !== null
              ? `${Math.round(initialRow.aiConfidence * 100)}%`
              : 'Unavail.'}
          </dd>
        </div>
        <div className="flex items-baseline justify-between py-2">
          <dt className="text-[#8F6074]">Current Stamp Status</dt>
          <dd className="font-mono text-[12px] font-semibold uppercase text-[#B83F59]">
            {status.replace(/_/g, ' ')}
          </dd>
        </div>
      </dl>

      <label className="block space-y-1.5">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074]">
          Physical Field Condition (Manual Inspection)
        </span>
        <select
          aria-label={`Manual sign condition for segment ${initialRow.segmentNumber}`}
          value={condition}
          onChange={(e) => handleCondition(e.target.value)}
          className="st-focus-ring w-full rounded-[9px] border border-[#D9A7B0] bg-[#FFF9F6] px-3 py-2 text-[13.5px] font-medium text-[#452637] cursor-pointer"
        >
          {MANUAL_CONDITION_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>

      <div className="space-y-2 border-t border-[#E3A7AF]/50 pt-4">
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074]">
          Engineer Verification Stamp
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <VerifyStampButton
            variant="confirm"
            label="Confirm Sign"
            onClick={() => handleStamp('CONFIRMED')}
          />
          <VerifyStampButton
            variant="reject"
            label="Reject"
            onClick={() => handleStamp('REJECTED')}
          />
          <VerifyStampButton
            variant="maintenance"
            label="Flag Maintenance"
            onClick={() => handleStamp('MAINTENANCE_REQUESTED')}
          />
        </div>
        {notice && <p className="text-[12.5px] font-medium text-[#B83F59]">{notice}</p>}
      </div>

      <div className="border-t border-[#E3A7AF]/50 pt-3">
        <LocateMapButton
          active
          label={`Locate Segment ${initialRow.segmentNumber} on Map`}
          className="w-full justify-center"
          onClick={onLocate}
        />
      </div>
    </div>
  );
}

export default function SignAuditSection({ analytics }) {
  const { corridor, segments } = analytics;
  const backendLive = isBackendConfigured();
  const { locateOnMap, openDetailPanel, detailPanel } = useAnalyticsStudio();

  const [inventoryByCorridor, setInventoryByCorridor] = useState({});
  const [, setLiveSignValidation] = useState(null);
  const [liveGapAudit, setLiveGapAudit] = useState(null);

  useEffect(() => {
    if (!backendLive || !isValidMongoObjectId(corridor.id)) return undefined;
    let active = true;
    Promise.all([
      speedtwinApi.signAudit.inventory(corridor.id),
      speedtwinApi.signAudit.validation(),
      speedtwinApi.signAudit.gapAudit(corridor.id),
    ]).then(([invRes, valRes, gapRes]) => {
      if (!active) return;
      if (gapRes.ok && gapRes.data) {
        setLiveGapAudit(gapRes.data.gapAudit || gapRes.data);
      }
      if (invRes.ok) {
        const mapped = (invRes.data?.signs || invRes.data?.observations || []).map((s) => {
          const segMatch = segments.find(
            (seg) => seg.segmentCode === s.segmentCode || seg.id === String(s.segmentId)
          );
          return {
            id: String(s._id),
            corridorId: String(s.corridorId || corridor.id),
            segmentNumber: segMatch?.segmentNumber || 1,
            coord: s.location?.coordinates || [79.546, 11.926],
            expectedSignType: s.signType || 'OTHER_SAFETY_SIGN',
            observedSignType: s.observedValue ? `${s.signType} (${s.observedValue})` : s.signType,
            ocrExtractedDigits:
              s.numericSpeedLimitKmh != null ? String(s.numericSpeedLimitKmh) : null,
            aiConfidence: s.detectionConfidence ?? null,
            manualCondition: s.condition || 'UNINSPECTED',
            conflictAlert: null,
            reviewStatus:
              s.verificationStatus === 'SIGN_VERIFIED'
                ? 'CONFIRMED'
                : s.verificationStatus === 'DISMISSED'
                  ? 'REJECTED'
                  : 'PENDING',
            boundingBox: null,
            provenance: 'CONNECTED_BACKEND',
          };
        });
        setInventoryByCorridor((prev) => ({ ...prev, [corridor.id]: mapped }));
      }
      if (valRes.ok) {
        setLiveSignValidation(valRes.data?.validation || null);
      }
    });
    return () => {
      active = false;
    };
  }, [backendLive, corridor.id]);

  const inventory = useMemo(() => {
    if (inventoryByCorridor[corridor.id]) return inventoryByCorridor[corridor.id];
    if (backendLive) return [];
    return buildPreviewSignAuditInventory(corridor.id, segments);
  }, [inventoryByCorridor, backendLive, corridor.id, segments]);

  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState(null);
  const [uploadedFileName, setUploadedFileName] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const [inferring, setInferring] = useState(false);
  const [inferenceResult, setInferenceResult] = useState(null);
  const [actionNotice, setActionNotice] = useState(null);

  useEffect(() => {
    return () => {
      if (uploadedPreviewUrl) URL.revokeObjectURL(uploadedPreviewUrl);
    };
  }, [uploadedPreviewUrl]);

  const updateInventory = (updater) => {
    setInventoryByCorridor((prev) => {
      const current = prev[corridor.id] || (backendLive ? [] : buildPreviewSignAuditInventory(corridor.id, segments));
      return { ...prev, [corridor.id]: updater(current) };
    });
  };

  const handleClearUpload = () => {
    if (uploadedPreviewUrl) URL.revokeObjectURL(uploadedPreviewUrl);
    setUploadedPreviewUrl(null);
    setUploadedFileName(null);
    setInferenceResult(null);
    setUploadError(null);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setInferenceResult(null);

    if (!ALLOWED_IMAGE_MIMES.includes(file.type)) {
      setUploadError(
        'Unsupported file type. SignAudit AI accepts still road photographs only (JPEG, PNG, or WebP). Video uploads are not supported.'
      );
      e.target.value = '';
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setUploadError('Image exceeds the 8 MB maximum size.');
      e.target.value = '';
      return;
    }

    if (uploadedPreviewUrl) URL.revokeObjectURL(uploadedPreviewUrl);
    const objectUrl = URL.createObjectURL(file);
    setUploadedPreviewUrl(objectUrl);
    setUploadedFileName(file.name);

    if (backendLive) {
      setInferring(true);
      const fd = new FormData();
      fd.append('image', file);
      if (isValidMongoObjectId(corridor.id)) fd.append('corridorId', corridor.id);
      if (segments[0] && isValidMongoObjectId(segments[0].id)) fd.append('segmentId', segments[0].id);
      const res = await speedtwinApi.signAudit.inferImage(fd);
      setInferring(false);
      if (!res.ok) {
        setUploadError(
          res.error || 'SignAudit AI inference failed on backend (sign in as Engineer if required).'
        );
      } else {
        const cv = res.data?.cvExecution || {};
        const obs = res.data?.signObservation || {};
        const firstDet = cv.detections?.[0] || null;
        setInferenceResult({
          provenance: 'CONNECTED_BACKEND',
          ocrDigits:
            cv.ocrResult?.candidateSpeedLimitKmh != null
              ? String(cv.ocrResult.candidateSpeedLimitKmh)
              : obs.numericSpeedLimitKmh != null
                ? String(obs.numericSpeedLimitKmh)
                : null,
          aiConfidence:
            typeof firstDet?.confidence === 'number'
              ? firstDet.confidence
              : typeof obs.detectionConfidence === 'number'
                ? obs.detectionConfidence
                : null,
          boundingBox: firstDet?.bbox
            ? {
                x: firstDet.bbox[0],
                y: firstDet.bbox[1],
                width: firstDet.bbox[2],
                height: firstDet.bbox[3],
              }
            : null,
          detectedLabel:
            firstDet?.className || obs.signType || cv.status || 'Processed by COCO-SSD + OCR',
          note: `Backend status: ${cv.status || 'EXECUTED'} (${cv.inferenceLatencyMs ?? '--'} ms). Human IRC:67 confirmation required before legal use.`,
        });
        if (obs._id) {
          updateInventory((list) => [
            {
              id: String(obs._id),
              corridorId: corridor.id,
              segmentNumber: 1,
              coord: obs.location?.coordinates || [79.546, 11.926],
              expectedSignType: obs.signType || 'OTHER_SAFETY_SIGN',
              observedSignType: obs.observedValue || obs.signType || 'Uploaded image',
              ocrExtractedDigits:
                obs.numericSpeedLimitKmh != null ? String(obs.numericSpeedLimitKmh) : null,
              aiConfidence: obs.detectionConfidence ?? null,
              manualCondition: obs.condition || 'GOOD',
              conflictAlert: null,
              reviewStatus: 'PENDING',
              provenance: 'CONNECTED_BACKEND',
            },
            ...list,
          ]);
        }
      }
    } else {
      setInferenceResult({
        provenance: 'UI_PREVIEW_DEMO',
        ocrDigits: null,
        aiConfidence: null,
        boundingBox: null,
        detectedLabel: 'Inference unavailable in offline preview',
        note: 'Photograph validated locally. Connect backend API to execute COCO-SSD + Tesseract OCR — detections and confidence scores are never fabricated offline.',
      });
    }
    e.target.value = '';
  };

  const handleManualConditionChange = (signId, manualCondition) => {
    updateInventory((list) =>
      list.map((row) => (row.id === signId ? { ...row, manualCondition } : row))
    );
    setActionNotice(`Condition updated to ${manualCondition} for ${signId}.`);
  };

  const handleHumanReviewAction = async (signId, reviewStatus) => {
    if (backendLive && isValidMongoObjectId(signId)) {
      const action = reviewStatus === 'REJECTED' ? 'dismiss' : 'verify';
      const res = await speedtwinApi.signAudit.reviewSign(signId, { action });
      if (!res.ok) {
        setActionNotice(`Backend review error: ${res.error}`);
        return { ok: false, error: res.error };
      }
    }
    updateInventory((list) =>
      list.map((row) => (row.id === signId ? { ...row, reviewStatus } : row))
    );
    setActionNotice(`Sign record ${signId} stamped ${reviewStatus.replace(/_/g, ' ')}.`);
    return { ok: true };
  };

  const handleLocateSignRow = (row) => {
    const matched = segments.find((s) => s.segmentNumber === Number(row.segmentNumber));
    if (!matched) return;
    locateOnMap({
      segmentId: matched.id,
      visualMode: 'decision',
      title: `SignAudit · Seg ${row.segmentNumber}`,
      contextNote: `${row.expectedSignType} · Condition: ${row.manualCondition}`,
    });
  };

  const openSignReviewSheet = (row) => {
    openDetailPanel({
      id: `signaudit-review-${row.id}`,
      eyebrow: `SignAudit Studio · Segment ${row.segmentNumber}`,
      title: 'Focused Sign Verification',
      subtitle: `${corridor.code} · Record ${row.id}`,
      tone: 'rose',
      content: (
        <SignInspectionSheet
          key={`${row.id}-${row.manualCondition}-${row.reviewStatus}`}
          initialRow={row}
          onConditionChange={handleManualConditionChange}
          onReviewAction={handleHumanReviewAction}
          onLocate={() => handleLocateSignRow(row)}
        />
      ),
    });
  };

  const openCapabilityPanel = () => {
    openDetailPanel({
      id: 'signaudit-capabilities',
      eyebrow: 'SignAudit AI · Scope & Boundaries',
      title: 'CV Pipeline & Verification Limits',
      subtitle: 'COCO-SSD + Tesseract OCR still-frame workflow',
      tone: 'amber',
      content: (
        <div className="space-y-3 text-[13.5px] leading-relaxed text-[#6E4458]">
          <p>
            The connected backend uses{' '}
            <strong className="text-[#452637]">COCO-SSD object detection + Tesseract OCR</strong>{' '}
            on still road photographs (JPEG, PNG, WebP).
          </p>
          <p>
            Automated IRC:67 Indian sign taxonomy classification, faded/damaged/obstructed
            condition grading, and raw MP4 dashcam video processing are not automated — engineers
            assign physical sign conditions manually inside each sign’s inspection sheet and stamp
            confirmation before updating official posted speed limits.
          </p>
        </div>
      ),
    });
  };

  const conflictCount = inventory.filter((r) => Boolean(r.conflictAlert)).length;
  const inspectedCount = inventory.filter((r) => r.manualCondition !== 'UNINSPECTED').length;

  return (
    <div className="space-y-8">
      {/* 1. Studio Header + Quiet Inline Totals */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-[#B83F59]">
              SignAudit AI · Photographic Inspection Studio
            </span>
            <DataProvenanceBadge
              state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
              compact
            />
          </div>
          <h2 className="font-editorial text-[24px] sm:text-[27px] font-semibold text-[#452637] leading-tight">
            Road Signage Verification · {corridor.code}
          </h2>
        </div>

        <div className="flex items-baseline gap-6 font-mono tabular-nums text-[13px]">
          <span>
            <span className="font-sans text-[#8F6074]">Inspected </span>
            <strong className="text-[17px] text-[#452637]">
              {inspectedCount}/{inventory.length}
            </strong>
          </span>
          <span>
            <span className="font-sans text-[#8F6074]">Conflicts </span>
            <strong className="text-[17px] text-[#B45309]">{conflictCount}</strong>
          </span>
        </div>
      </section>

      {/* 2. Dominant Centerpiece: Clean Photographic Light-Table Surface */}
      <section aria-label="Road sign photograph inspection light-table">
        {!uploadedPreviewUrl ? (
          <div className="flex flex-col items-center justify-center gap-4 rounded-[16px] border border-dashed border-[#D3939E] bg-[#FFFDFB] px-6 py-9 text-center">
            <div className="flex items-center gap-4">
              <RoadSignMiniSvg kind="speed" value="60" size={44} />
              <RoadSignMiniSvg kind="warning" size={44} />
              <RoadSignMiniSvg kind="school" size={44} />
            </div>

            <div className="max-w-lg space-y-1">
              <h3 className="font-editorial text-[21px] font-semibold text-[#452637]">
                Place a road sign photograph on the inspection surface
              </h3>
              <p className="text-[13.5px] text-[#6E4458]">
                Still JPEG, PNG, or WebP frames (max 8 MB). OCR and detection run only when backend
                is connected and are never fabricated offline.
              </p>
            </div>

            <UploadEvidenceButton
              prominent
              label="Select Road Photograph"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageUpload}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 rounded-[16px] bg-[#FFFDFB] p-5 ring-1 ring-[#E3A7AF]/60 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[12.5px] font-medium text-[#452637] truncate max-w-[320px]">
                  {uploadedFileName}
                </span>
                <div className="flex items-center gap-2">
                  <UploadEvidenceButton
                    label="Replace"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageUpload}
                  />
                  <button
                    type="button"
                    onClick={handleClearUpload}
                    className="st-focus-ring inline-flex items-center gap-1 rounded-[9px] border border-[#D9A7B0] bg-[#FFFDFB] px-2.5 py-1.5 text-[12px] font-semibold text-[#6E4458] hover:text-[#452637] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              <div className="relative flex max-h-[340px] items-center justify-center overflow-hidden rounded-[12px] border border-[#E3A7AF]/70 bg-[#F7ECEB]">
                <img
                  src={uploadedPreviewUrl}
                  alt="Uploaded road sign photograph"
                  className="max-h-[340px] w-auto object-contain"
                />
                {inferenceResult?.boundingBox && (
                  <div
                    style={{
                      left: `${(inferenceResult.boundingBox.x ?? 0) <= 1 ? (inferenceResult.boundingBox.x ?? 0) * 100 : 0}%`,
                      top: `${(inferenceResult.boundingBox.y ?? 0) <= 1 ? (inferenceResult.boundingBox.y ?? 0) * 100 : 0}%`,
                      width: `${(inferenceResult.boundingBox.width ?? inferenceResult.boundingBox.w ?? 0) <= 1 ? (inferenceResult.boundingBox.width ?? inferenceResult.boundingBox.w ?? 0) * 100 : 25}%`,
                      height: `${(inferenceResult.boundingBox.height ?? inferenceResult.boundingBox.h ?? 0) <= 1 ? (inferenceResult.boundingBox.height ?? inferenceResult.boundingBox.h ?? 0) * 100 : 25}%`,
                    }}
                    className="pointer-events-none absolute border-2 border-[#B83F59] bg-[#B83F59]/12"
                  >
                    <span className="absolute -top-6 left-0 rounded bg-[#B83F59] px-2 py-0.5 text-[11px] font-semibold text-[#FFFDFB]">
                      {inferenceResult.detectedLabel}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 lg:border-l lg:border-[#E3A7AF]/50 lg:pl-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-editorial text-[19px] font-semibold text-[#452637]">
                  Detection Readout
                </h3>
                {inferenceResult && (
                  <DataProvenanceBadge state={inferenceResult.provenance} compact />
                )}
              </div>

              {inferring ? (
                <p className="text-[13px] font-medium text-[#0284C7]">
                  Running backend COCO-SSD + Tesseract OCR pipeline…
                </p>
              ) : inferenceResult ? (
                <div className="space-y-3.5 tabular-nums">
                  <div className="grid grid-cols-2 divide-x divide-[#E3A7AF]/50 border-y border-[#E3A7AF]/50 py-3">
                    <div className="pr-3">
                      <div className="text-[11.5px] text-[#8F6074]">OCR Digits</div>
                      <div className="mt-1 font-mono text-[22px] font-semibold text-[#452637]">
                        {inferenceResult.ocrDigits ?? 'Unavailable'}
                      </div>
                    </div>
                    <div className="pl-3">
                      <div className="text-[11.5px] text-[#8F6074]">AI Confidence</div>
                      <div className="mt-1 font-mono text-[22px] font-semibold text-[#452637]">
                        {inferenceResult.aiConfidence !== null
                          ? `${Math.round(inferenceResult.aiConfidence * 100)}%`
                          : 'Unavailable'}
                      </div>
                    </div>
                  </div>

                  <div className="text-[13.5px] text-[#452637]">
                    <strong>Recognised:</strong> {inferenceResult.detectedLabel}
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#6E4458]">{inferenceResult.note}</p>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {uploadError && <p className="mt-2.5 text-[13px] font-medium text-[#D12E47]">{uploadError}</p>}
      </section>

      {/* 3. Unboxed Visual Signage Inspection Rows (Only 2 Clean Controls per Row: Review + Locate) */}
      <section className="border-t border-[#E3A7AF]/60 pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
          <div>
            <h3 className="font-editorial text-[21px] font-semibold text-[#452637]">
              Expected vs Observed Signage · {corridor.code}
            </h3>
            <p className="mt-0.5 text-[13px] text-[#6E4458]">
              Open Review on any row to grade physical sign condition and apply verification stamps
            </p>
          </div>
          {actionNotice && (
            <span className="text-[12.5px] font-medium text-[#B83F59]">{actionNotice}</span>
          )}
        </div>

        <div className="divide-y divide-[#E3A7AF]/45 tabular-nums">
          {inventory.map((row) => {
            const glyph = inferSignGlyph(row.expectedSignType);
            const isSheetOpen = detailPanel?.id === `signaudit-review-${row.id}`;
            const statusTone =
              row.reviewStatus === 'CONFIRMED'
                ? 'text-[#0E7A56]'
                : row.reviewStatus === 'MAINTENANCE_REQUESTED'
                  ? 'text-[#B45309]'
                  : row.reviewStatus === 'REJECTED'
                    ? 'text-[#D12E47]'
                    : 'text-[#8F6074]';

            return (
              <div
                key={row.id}
                className={`flex flex-wrap items-center justify-between gap-4 py-3.5 px-3 -mx-3 rounded-[11px] transition-colors ${
                  isSheetOpen ? 'bg-[#FFEBE8]/70' : 'hover:bg-[#FFF3F0]/75'
                }`}
              >
                <div className="flex items-start gap-3 min-w-[240px] flex-1">
                  <RoadSignMiniSvg kind={glyph.kind} value={glyph.value} size={34} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="font-mono text-[13.5px] font-semibold text-[#452637]">
                        Seg {row.segmentNumber}
                      </span>
                      <span className="font-medium text-[14px] text-[#452637]">
                        {row.expectedSignType}
                      </span>
                      <span className="font-mono text-[11.5px] text-[#8F6074]">
                        {row.coord[1].toFixed(4)}, {row.coord[0].toFixed(4)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12.5px] text-[#6E4458]">
                      <span>Observed: {row.observedSignType || 'Not observed'}</span>
                      <span className="font-mono text-[11.5px] text-[#8F6074]">
                        Condition: {row.manualCondition}
                      </span>
                      <span className={`font-mono text-[11px] font-semibold uppercase ${statusTone}`}>
                        · {row.reviewStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    {row.conflictAlert && (
                      <div className="mt-1 flex items-center gap-1 text-[12px] font-medium text-[#B45309]">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        <span>{row.conflictAlert}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <InspectLensButton
                    compact
                    label="Review"
                    active={isSheetOpen}
                    onClick={() => openSignReviewSheet(row)}
                  />
                  <LocateMapButton
                    compact
                    label="Locate"
                    onClick={() => handleLocateSignRow(row)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Pipeline Limits Shifted to Hanging Engineering Tab */}
      <section className="border-t border-[#E3A7AF]/60 pt-5">
        <HangingDetailTab
          title="CV Pipeline & Verification Limits"
          meta="COCO-SSD + OCR"
          tone="amber"
          active={detailPanel?.id === 'signaudit-capabilities'}
          onClick={openCapabilityPanel}
        />
      </section>
    </div>
  );
}
