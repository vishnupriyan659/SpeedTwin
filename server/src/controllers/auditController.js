import { AuditLog } from '../models/index.js';

export async function listAuditLogs(req, res, next) {
  try {
    const filter = {};
    if (req.query.corridorId) filter.corridorId = req.query.corridorId;
    if (req.query.eventType) filter.eventType = req.query.eventType;
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));

    const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    res.json({ success: true, count: logs.length, logs });
  } catch (err) {
    next(err);
  }
}
