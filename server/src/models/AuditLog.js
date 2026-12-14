import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    eventType: { type: String, required: true, index: true },
    actor: { type: String, default: 'system' },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', default: null },
    summary: { type: String, required: true },
    details: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
