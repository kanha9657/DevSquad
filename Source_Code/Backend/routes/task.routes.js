import { Router } from 'express';
import Task from '../models/grievanceTask.model.js';
import Complaint from '../models/complaint.model.js';
import Department from '../models/department.model.js';
import User from '../models/user.model.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { officerScope } from '../services/complaint.service.js';
import { logAudit } from '../services/audit.service.js';
import { notifyUser } from '../services/notification.service.js';
import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { isReady, isHandoffLoop } from '../utils/taskRules.js';

const router = Router();
router.use(protect, authorize('officer', 'admin'));

const isAdmin = (u) => u.role === 'admin';
const inScope = (u, id) => Complaint.exists({ _id: id, ...officerScope(u) });
const officerOf = async (departmentId) => (await User.findOne({ role: 'officer', departmentId }))?._id;

// ?complaintId= lists one grievance; without it, the caller's department tasks.
router.get('/', asyncHandler(async (req, res) => {
  const { complaintId } = req.query;
  let filter = isAdmin(req.user) ? {} : { departmentId: req.user.departmentId ?? null };
  if (complaintId) {
    const allowed = isAdmin(req.user) || await inScope(req.user, complaintId)
      || await Task.exists({ complaintId, departmentId: req.user.departmentId });
    if (!allowed) throw new ApiError(403, 'Not allowed to view these tasks');
    filter = { complaintId };
  }
  const found = await Task.find(filter).sort({ createdAt: 1 }).limit(200);
  const all = await Task.find({ complaintId: { $in: found.map((t) => t.complaintId) } });
  await Task.populate(found, [
    { path: 'complaintId', select: 'ticketId' },
    { path: 'departmentId transfers.from transfers.to', select: 'name' },
    { path: 'owner escalatedTo transfers.by', select: 'username' },
    { path: 'dependsOn', select: 'title status' },
  ]);
  const tasks = found.map((t) => ({
    ...t.toObject(),
    ready: isReady({ dependsOn: t.dependsOn.map((d) => d._id) }, all),
    canAct: isAdmin(req.user) || String(t.departmentId?._id) === String(req.user.departmentId),
  }));
  sendSuccess(res, 200, 'Tasks', { tasks, departments: await Department.find({ isActive: true }).select('name') });
}));

router.post('/', asyncHandler(async (req, res) => {
  const { complaintId, title, departmentId, deadline, dependsOn = [] } = req.body;
  if (!await inScope(req.user, complaintId)) throw new ApiError(403, 'Not your grievance');
  if (!title?.trim() || !await Department.exists({ _id: departmentId }) || !(new Date(deadline) > new Date())) {
    throw new ApiError(400, 'Title, department and a future deadline are required');
  }
  // Dependencies must already exist, so a cycle cannot be created.
  if (await Task.countDocuments({ _id: { $in: dependsOn }, complaintId }) !== dependsOn.length) {
    throw new ApiError(400, 'Invalid dependency');
  }
  const task = await Task.create({ complaintId, title, departmentId, deadline, dependsOn, owner: await officerOf(departmentId) });
  await logAudit({ actorId: req.user._id, actorType: req.user.role, complaintId, action: 'TASK_CREATED', description: title });
  sendSuccess(res, 201, 'Task created', { id: task._id });
}));

// action: start | progress | complete | transfer
router.patch('/:id', asyncHandler(async (req, res) => {
  const { action, note, departmentId } = req.body;
  const task = await Task.findById(req.params.id);
  if (!task) throw new ApiError(404, 'Task not found');
  if (!isAdmin(req.user) && String(task.departmentId) !== String(req.user.departmentId)) {
    throw new ApiError(403, 'This task belongs to another department');
  }
  if (task.status === 'Completed') throw new ApiError(409, 'Task is already completed');
  if (task.status === 'Escalated' && !(isAdmin(req.user) && action === 'transfer')) {
    throw new ApiError(409, 'Escalated: a senior officer must decide the department');
  }
  let message = 'Task updated';
  let alerts = [];

  if (action === 'start' || action === 'complete') {
    const all = await Task.find({ complaintId: task.complaintId });
    if (!isReady(task, all)) throw new ApiError(409, 'Blocked: finish the earlier task first');
    task.status = action === 'start' ? 'In_Progress' : 'Completed';
  } else if (action === 'progress' && note?.trim()) {
    task.progress.push({ note, by: req.user._id });
  } else if (action === 'transfer' && note?.trim()) {
    if (String(departmentId) === String(task.departmentId) || !await Department.exists({ _id: departmentId })) {
      throw new ApiError(400, 'Choose a different department');
    }
    // An admin decision on an escalated task overrides the loop rule.
    const loop = task.status !== 'Escalated' && isHandoffLoop(task, departmentId);
    task.transfers.push({ from: task.departmentId, to: departmentId, by: req.user._id, reason: note, progressCount: task.progress.length, blocked: loop });
    if (loop) {
      const admins = await User.find({ role: 'admin' }).select('_id');
      task.status = 'Escalated';
      task.escalatedTo = admins[0]?._id;
      alerts = admins.map((a) => a._id);
      message = 'Loop detected: transfer stopped and senior officer alerted';
    } else {
      task.departmentId = departmentId;
      task.owner = await officerOf(departmentId);
      task.status = 'Open';
      task.escalatedTo = undefined;
    }
  } else {
    throw new ApiError(400, 'Invalid action or missing note');
  }

  await task.save();
  await logAudit({ actorId: req.user._id, actorType: req.user.role, complaintId: task.complaintId,
    action: alerts.length ? 'TASK_LOOP_ESCALATED' : `TASK_${action.toUpperCase()}`, description: `${task.title}${note ? `: ${note}` : ''}` });
  await Promise.all(alerts.map((userId) => notifyUser({ userId, complaintId: task.complaintId,
    title: 'Task hand-off loop', message: `"${task.title}" was stopped and needs your decision.` })));
  sendSuccess(res, 200, message, { status: task.status });
}));

export default router;
