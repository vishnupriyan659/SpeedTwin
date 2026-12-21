import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  AlertTriangle,
  Upload,
  CheckCircle2,
  XCircle,
  Wrench,
  ShieldAlert,
  Info,
  Image as ImageIcon,
} from 'lucide-react';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import { buildPreviewSignAuditInventory } from '../../../services/previewFixtures.js';
import { isBackendConfigured, isValidMongoObjectId, speedtwinApi } from '../../../services/speedtwinApiClient.js';

const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MANUAL_CONDITION_OPTIONS = [
  { id: 'GOOD', label: 'Good' },
  { id: 'FADED', label: 'Faded' },
  { id: 'DAMAGED', label: 'Damaged' },
  { id: 'OBSTRUCTED', label: 'Obstructed' },
  { id: 'MISSING', label: 'Missing' },
  { id: 'UNINSPECTED', label: 'Uninspected' },
];

export default function SignAuditSection({ analytics }) {
  const { corridor, segments } = analytics;
  const backendLive = isBackendConfigured();

  const [inventoryByCorridor, setInventoryByCorridor] = useState({});
  const [liveSignValidation, setLiveSignValidation] = useState(null);

  useEffect(() => {
    if (!backendLive || !isValidMongoObjectId(corridor.id)) return;
    let active = true;
    Promise.all([
      speedtwinApi.signAudit.inventory(corridor.id),
      speedtwinApi.signAudit.validation(),
    ]).then(([invRes, valRes]) => {
      if (!active) return;
      if (invRes.ok) {
        const mapped = (invRes.data?.signs || invRes.data?.observations || []).map((s) => {
          const segMatch = segments.find((seg) => seg.segmentCode === s.segmentCode || seg.id === String(s.segmentId));
          return {
            id: String(s._id),
            corridorId: String(s.corridorId || corridor.id),
            segmentNumber: segMatch?.segmentNumber || 1,
            coord: s.location?.coordinates || [79.546, 11.926],
            expectedSignType: s.signType || 'OTHER_SAFETY_SIGN',
            observedSignType: s.observedValue ? `${s.signType} (${s.observedValue})` : s.signType,
            ocrExtractedDigits: s.numericSpeedLimitKmh != null ? String(s.numericSpeedLimitKmh) : null,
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
      if (uploadedPreviewUrl) {
        URL.revokeObjectURL(uploadedPreviewUrl);
      }
    };
  }, [uploadedPreviewUrl]);

  const updateInventory = (updater) => {
    setInventoryByCorridor((prev) => {
      const current = prev[corridor.id] || buildPreviewSignAuditInventory(corridor.id, segments);
      return { ...prev, [corridor.id]: updater(current) };
    });
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setInferenceResult(null);

    // Strictly reject videos (including MP4) and non-image MIME types
    if (!ALLOWED_IMAGE_MIMES.includes(file.type)) {
      setUploadError(
        'Unsupported file type. SignAudit AI accepts road images only (JPEG, PNG, or WebP). Raw video uploads (.mp4/.mov) are not supported by the current backend pipeline.'
      );
      e.target.value = '';
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setUploadError('Image exceeds 8 MB maximum size.');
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
        setUploadError(res.error || 'SignAudit AI inference request failed on backend (sign in as Engineer if required).');
      } else {
        const cv = res.data?.cvExecution || {};
        const obs = res.data?.signObservation || {};
        const firstDet = cv.detections?.[0] || null;
        setInferenceResult({
          provenance: 'CONNECTED_BACKEND',
          ocrDigits: cv.ocrResult?.candidateSpeedLimitKmh != null ? String(cv.ocrResult.candidateSpeedLimitKmh) : obs.numericSpeedLimitKmh != null ? String(obs.numericSpeedLimitKmh) : null,
          aiConfidence:
            typeof firstDet?.confidence === 'number'
              ? firstDet.confidence
              : typeof obs.detectionConfidence === 'number'
                ? obs.detectionConfidence
                : null,
          boundingBox: firstDet?.bbox
            ? { x: firstDet.bbox[0], y: firstDet.bbox[1], width: firstDet.bbox[2], height: firstDet.bbox[3] }
            : null,
          detectedLabel: firstDet?.className || obs.signType || cv.status || 'Processed by COCO-SSD + OCR',
          note: `Backend status: ${cv.status || 'EXECUTED'} (${cv.inferenceLatencyMs ?? '--'} ms). Human IRC:67 verification required before legal use.`,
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
              ocrExtractedDigits: obs.numericSpeedLimitKmh != null ? String(obs.numericSpeedLimitKmh) : null,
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
        aiConfidence: null, // Strictly never fabricated
        boundingBox: null,
        detectedLabel: 'Inference unavailable in offline preview',
        note: 'Image validated locally. Connect VITE_SPEEDTWIN_API_BASE_URL to run live backend COCO-SSD + Tesseract OCR inference (AI confidence and OCR digits are never fabricated in preview mode).',
      });
    }
    e.target.value = '';
  };

  const handleManualConditionChange = async (signId, manualCondition) => {
    updateInventory((list) =>
      list.map((row) => (row.id === signId ? { ...row, manualCondition } : row))
    );
    setActionNotice(
      `Manual condition staged as ${manualCondition} for ${signId} (use Confirm or Reject to persist sign verification to backend).`
    );
  };

  const handleHumanReviewAction = async (signId, reviewStatus) => {
    if (backendLive && isValidMongoObjectId(signId)) {
      const action = reviewStatus === 'REJECTED' ? 'dismiss' : 'verify';
      const res = await speedtwinApi.signAudit.reviewSign(signId, { action });
      if (!res.ok) {
        setActionNotice(`Backend review error: ${res.error}`);
        return;
      }
    }
    updateInventory((list) =>
      list.map((row) => (row.id === signId ? { ...row, reviewStatus } : row))
    );
    setActionNotice(`Sign record ${signId} marked as ${reviewStatus.replace(/_/g, ' ')}.`);
  };

  const conflictCount = inventory.filter((r) => Boolean(r.conflictAlert)).length;
  const inspectedCount = inventory.filter((r) => r.manualCondition !== 'UNINSPECTED').length;

  return (
    <div className="space-y-5">
      {/* Header & Honest AI Capability Disclosure */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5DF2BC]">
              <Camera className="h-4 w-4" />
              <span>SignAudit AI · Road Maintenance Signage Audit</span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5FAFA]">
              Geotagged Signage Inventory &amp; Gap Audit · {corridor.code}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B7CCD1]">
              Supports road-image upload for backend COCO-SSD + Tesseract OCR digit extraction,
              expected-versus-observed signage gap auditing, speed-limit conflict detection, and
              human field confirmation workflows.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-right tabular-nums">
            <div className="rounded-xl border border-white/10 bg-[#03161D]/85 px-3.5 py-2.5">
              <div className="text-[10px] text-[#8FA8AE]">Manual Inspection</div>
              <div className="font-display text-lg font-extrabold text-[#F5FAFA]">
                {inspectedCount} / {inventory.length}
              </div>
            </div>
            <div className="rounded-xl border border-[#FFB547]/25 bg-[#03161D]/85 px-3.5 py-2.5">
              <div className="text-[10px] text-[#FFB547]">Speed-Limit Conflicts</div>
              <div className="font-display text-lg font-extrabold text-[#FFD085]">
                {conflictCount}
              </div>
            </div>
          </div>
        </div>

        {/* Honest Capability Limitation Banner */}
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FFB547]/35 bg-[#FFB547]/[0.08] px-3.5 py-2.5 text-xs text-[#FFE2B3]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
          <div>
            <strong className="font-semibold">Honest SignAudit AI Capability Disclosure:</strong>{' '}
            The current V10 backend uses generic <strong>COCO-SSD object detection + Tesseract OCR</strong>{' '}
            on still road images (JPEG/PNG/WebP). Full IRC:67 Indian traffic sign taxonomy
            classification, automatic faded/damaged/obstructed condition grading, and raw MP4
            dashcam video processing are <strong>not yet supported</strong> — use the manual
            condition selector below during field verification.
          </div>
        </div>
      </section>

      {/* Road Image Upload & Inference Panel */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Upload Road Image for OCR &amp; Detection
            </h3>
            <span className="text-[10.5px] text-[#8FA8AE]">Images only · No MP4 video</span>
          </div>

          <label className="st-interactive flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#5DF2BC]/35 bg-[#03161D]/80 px-4 py-6 text-center hover:border-[#5DF2BC]/70 cursor-pointer">
            <Upload className="h-6 w-6 text-[#5DF2BC]" />
            <div className="text-xs font-semibold text-[#F5FAFA]">
              Select Road Sign Photograph (JPEG, PNG, WebP)
            </div>
            <div className="text-[11px] text-[#8FA8AE]">
              Max 5 MB · Sends multipart image to{' '}
              <span className="font-mono text-[#CFE0E4]">POST /api/v9/signaudit/inspect</span>{' '}
              when backend is connected
            </div>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageUpload}
              className="sr-only"
            />
          </label>

          {uploadError && (
            <div className="rounded-xl border border-[#FF4D61]/40 bg-[#FF4D61]/10 px-3 py-2 text-xs text-[#FFB3BC]">
              {uploadError}
            </div>
          )}

          {inferring && (
            <div className="rounded-xl border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-2 text-xs text-[#BAE6FD]">
              Running backend COCO-SSD + Tesseract OCR inference...
            </div>
          )}

          {inferenceResult && (
            <div className="rounded-xl border border-white/10 bg-[#03161D]/85 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#F5FAFA]">Inference Output</span>
                <DataProvenanceBadge state={inferenceResult.provenance} compact />
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                <div className="rounded-lg border border-white/8 bg-[#021218] p-2">
                  <div className="text-[#8FA8AE]">OCR Extracted Digits</div>
                  <div className="font-display font-bold text-[#F5FAFA]">
                    {inferenceResult.ocrDigits ?? 'Unavailable'}
                  </div>
                </div>
                <div className="rounded-lg border border-white/8 bg-[#021218] p-2">
                  <div className="text-[#8FA8AE]">AI Confidence</div>
                  <div className="font-display font-bold text-[#9BB3B9]">
                    {inferenceResult.aiConfidence !== null
                      ? `${Math.round(inferenceResult.aiConfidence * 100)}%`
                      : 'Unavailable'}
                  </div>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-[#9BB3B9]">{inferenceResult.note}</p>
            </div>
          )}
        </div>

        {/* Image Preview & Bounding Box Overlay */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 lg:col-span-7 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/8">
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Detection &amp; Bounding Box Preview
            </h3>
            {uploadedFileName && (
              <span className="truncate max-w-[240px] font-mono text-[11px] text-[#9BB3B9]">
                {uploadedFileName}
              </span>
            )}
          </div>

          {uploadedPreviewUrl ? (
            <div className="relative mt-3 flex max-h-[280px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#021015]">
              <img
                src={uploadedPreviewUrl}
                alt="Uploaded road sign frame"
                className="max-h-[280px] w-auto object-contain"
              />
              {inferenceResult?.boundingBox && (
                <div
                  style={{
                    left: `${(inferenceResult.boundingBox.x ?? 0) <= 1 ? (inferenceResult.boundingBox.x ?? 0) * 100 : 0}%`,
                    top: `${(inferenceResult.boundingBox.y ?? 0) <= 1 ? (inferenceResult.boundingBox.y ?? 0) * 100 : 0}%`,
                    width: `${((inferenceResult.boundingBox.width ?? inferenceResult.boundingBox.w ?? 0) <= 1 ? (inferenceResult.boundingBox.width ?? inferenceResult.boundingBox.w ?? 0) * 100 : 25)}%`,
                    height: `${((inferenceResult.boundingBox.height ?? inferenceResult.boundingBox.h ?? 0) <= 1 ? (inferenceResult.boundingBox.height ?? inferenceResult.boundingBox.h ?? 0) * 100 : 25)}%`,
                  }}
                  className="pointer-events-none absolute border-2 border-[#5DF2BC] bg-[#5DF2BC]/15"
                >
                  <span className="absolute -top-5 left-0 rounded bg-[#5DF2BC] px-1.5 py-0.5 text-[10px] font-bold text-[#031B23]">
                    {inferenceResult.detectedLabel}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-3 flex h-[220px] flex-col items-center justify-center gap-2 rounded-xl border border-white/8 bg-[#03161D]/60 text-center text-xs text-[#8FA8AE]">
              <ImageIcon className="h-7 w-7 text-[#5A7882]" />
              <span>Upload a road sign image to preview frames and backend bounding boxes.</span>
              <span className="text-[11px] text-[#6B868E]">
                No stock detections or fake confidence scores are displayed.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Geotagged Inventory & Expected-vs-Observed Gap Audit Table */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Expected vs Observed Signage Gap Audit · {corridor.code}
            </h3>
            <p className="text-[11px] text-[#8FA8AE]">
              Review expected IRC:67 signs against field observations, assign manual physical
              conditions, and trigger maintenance workflows.
            </p>
          </div>
          {actionNotice && (
            <span className="rounded-lg border border-[#5DF2BC]/30 bg-[#5DF2BC]/10 px-2.5 py-1 text-[11px] text-[#A7F8DC]">
              {actionNotice}
            </span>
          )}
        </div>

        <div className="overflow-x-auto st-scroll">
          <table className="w-full min-w-[860px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[11px] text-[#8FA8AE]">
                <th className="py-2 pr-3 font-semibold">Seg / GPS</th>
                <th className="px-3 py-2 font-semibold">Expected Sign (IRC:67)</th>
                <th className="px-3 py-2 font-semibold">Observed / OCR</th>
                <th className="px-3 py-2 font-semibold">Manual Condition</th>
                <th className="px-3 py-2 font-semibold">Review Status</th>
                <th className="pl-3 py-2 font-semibold text-right">Human Review Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {inventory.map((row) => (
                <tr key={row.id} className="align-top hover:bg-white/[0.02]">
                  <td className="py-3 pr-3 tabular-nums">
                    <div className="font-display font-bold text-[#F5FAFA]">
                      Seg {row.segmentNumber}
                    </div>
                    <div className="text-[10px] text-[#8FA8AE]">
                      {row.coord[1].toFixed(4)}, {row.coord[0].toFixed(4)}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-[#E2EEF0]">{row.expectedSignType}</div>
                    {row.conflictAlert && (
                      <div className="mt-1 flex items-start gap-1 text-[10.5px] text-[#FFD085]">
                        <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0 text-[#FFB547]" />
                        <span>{row.conflictAlert}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-[#B7CCD1]">
                    <div>{row.observedSignType || 'Not observed'}</div>
                    <div className="mt-0.5 text-[10px] text-[#8FA8AE]">
                      OCR: {row.ocrExtractedDigits ?? 'Unavailable'} · AI Conf:{' '}
                      {row.aiConfidence !== null ? `${Math.round(row.aiConfidence * 100)}%` : 'Unavailable'}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <select
                      aria-label={`Manual sign condition for segment ${row.segmentNumber}`}
                      value={row.manualCondition}
                      onChange={(e) => handleManualConditionChange(row.id, e.target.value)}
                      className="st-focus-ring rounded-lg border border-white/14 bg-[#03141B] px-2 py-1 text-[11px] text-[#F5FAFA] cursor-pointer"
                    >
                      {MANUAL_CONDITION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        row.reviewStatus === 'CONFIRMED'
                          ? 'border-[#5DF2BC]/40 bg-[#5DF2BC]/12 text-[#5DF2BC]'
                          : row.reviewStatus === 'MAINTENANCE_REQUESTED'
                            ? 'border-[#FFB547]/40 bg-[#FFB547]/12 text-[#FFD085]'
                            : row.reviewStatus === 'REJECTED'
                              ? 'border-[#FF4D61]/40 bg-[#FF4D61]/12 text-[#FF8C97]'
                              : 'border-white/15 bg-white/[0.04] text-[#B7CCD1]'
                      }`}
                    >
                      {row.reviewStatus.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="pl-3 py-3 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => handleHumanReviewAction(row.id, 'CONFIRMED')}
                        className="st-interactive rounded-lg border border-[#5DF2BC]/35 bg-[#5DF2BC]/10 px-2 py-1 text-[10.5px] font-semibold text-[#5DF2BC] hover:bg-[#5DF2BC]/20 cursor-pointer inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Confirm</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHumanReviewAction(row.id, 'REJECTED')}
                        className="st-interactive rounded-lg border border-[#FF4D61]/35 bg-[#FF4D61]/10 px-2 py-1 text-[10.5px] font-semibold text-[#FF8C97] hover:bg-[#FF4D61]/20 cursor-pointer inline-flex items-center gap-1"
                      >
                        <XCircle className="h-3 w-3" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHumanReviewAction(row.id, 'MAINTENANCE_REQUESTED')}
                        className="st-interactive rounded-lg border border-[#FFB547]/35 bg-[#FFB547]/10 px-2 py-1 text-[10.5px] font-semibold text-[#FFD085] hover:bg-[#FFB547]/20 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Wrench className="h-3 w-3" />
                        <span>Request Maint.</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-white/8 bg-[#03161D]/60 px-3 py-2 text-[11px] text-[#9BB3B9]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5DF2BC]" />
          <span>
            Every SignAudit AI detection requires human confirmation before entering official road
            maintenance work orders or updating verified posted speed limits.
          </span>
        </div>
      </section>
    </div>
  );
}
