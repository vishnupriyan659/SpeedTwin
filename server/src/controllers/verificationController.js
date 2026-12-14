import { VerificationTask, AuditLog } from '../models/index.js';
import { confirmVerificationTaskWorkflow } from '../services/corridorPipelineService.js';

export async function listVerificationTasks(req, res, next) {
  try {
    const filter = {};
    if (req.query.corridorId) {
      filter.corridorId = req.query.corridorId;
    }
    if (req.query.status && req.query.status !== 'ALL') {
      filter.status = req.query.status;
    }

    const tasks = await VerificationTask.find(filter)
      .sort({ status: 1, verificationPriorityScore: -1 })
      .lean();

    const summary = {
      pending: tasks.filter((t) => t.status === 'PENDING').length,
      confirmed: tasks.filter((t) => t.status === 'CONFIRMED').length,
      dismissed: tasks.filter((t) => t.status === 'DISMISSED').length
    };

    res.json({ success: true, summary, tasks });
  } catch (err) {
    next(err);
  }
}

export async function confirmVerificationTask(req, res, next) {
  try {
    const { confirmedValue, confirmedBy, evidenceSourceNote } = req.validatedBody;
    const result = await confirmVerificationTaskWorkflow({
      taskId: req.params.taskId,
      confirmedValue,
      confirmedBy: confirmedBy || req.actorName,
      evidenceSourceNote
    });

    res.json({
      success: true,
      task: result.task,
      segment: result.segment,
      beforeSnapshot: result.beforeSnapshot,
      afterSnapshot: result.afterSnapshot
    });
  } catch (err) {
    if (err.message.includes('not found')) {
      return res.status(404).json({ success: false, error: err.message });
    }
    if (err.message.includes('already been confirmed')) {
      return res.status(409).json({ success: false, error: err.message });
    }
    next(err);
  }
}

export async function dismissVerificationTask(req, res, next) {
  try {
    const task = await VerificationTask.findById(req.params.taskId);
    if (!task) {
      return res.status(404).json({ success: false, error: 'Verification task not found' });
    }
    if (task.status === 'CONFIRMED') {
      return res.status(409).json({ success: false, error: 'Cannot dismiss an already confirmed verification task.' });
    }

    task.status = 'DISMISSED';
    task.resolution = {
      confirmedBy: req.actorName || 'engineer',
      confirmedAt: new Date(),
      evidenceSourceNote: req.body?.reason || 'Deferred / not applicable during field audit'
    };
    await task.save();

    await AuditLog.create({
      eventType: 'VERIFICATION_TASK_DISMISSED',
      actor: req.actorName || 'engineer',
      corridorId: task.corridorId,
      segmentId: task.segmentId,
      summary: `Dismissed verification task for ${task.missingAttribute} on ${task.segmentCode}`
    });

    res.json({ success: true, task });
  } catch (err) {
    next(err);
  }
}
