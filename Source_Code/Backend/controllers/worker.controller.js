import Complaint from '../models/complaint.model.js';
import User from '../models/user.model.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { uploadImages } from '../config/cloudinary.js';
import { verifyRepair } from '../services/verification.service.js';
import { transitionStatus, redactForStaff } from '../services/complaint.service.js';
import { logAudit } from '../services/audit.service.js';
import { notifyUser } from '../services/notification.service.js';
import { ACTIVE_WORK_STATUSES } from '../config/constants.js';

const WORKER_SELECT = 'ticketId description images location mobileNumber priority status deadline workImage amount aiAssessment.identityHiding createdAt';

const mine = async (req) => {
  const c = await Complaint.findOne({ _id: req.params.id, assignedWorker: req.user._id });
  if (!c) throw new ApiError(404, 'Complaint not found');
  return c;
};

export const dashboard = asyncHandler(async (req, res) => {
  const w = req.user;
  const [counts, active] = await Promise.all([
    Complaint.aggregate([{ $match: { assignedWorker: w._id } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Complaint.find({ assignedWorker: w._id, status: { $in: ACTIVE_WORK_STATUSES } }).select(WORKER_SELECT).sort('deadline').limit(10),
  ]);
  sendSuccess(res, 200, 'Dashboard fetched', {
    worker: { username: w.username, workerStatus: w.workerStatus, isOnline: w.isOnline, leaveFrom: w.leaveFrom, leaveTo: w.leaveTo, leaveReason: w.leaveReason, balance: w.balance },
    counts: Object.fromEntries(counts.map((x) => [x._id, x.count])),
    activeComplaints: active.map(redactForStaff),
  });
});

export const listComplaints = asyncHandler(async (req, res) => {
  const filter = { assignedWorker: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  const items = await Complaint.find(filter).select(WORKER_SELECT).sort('-updatedAt').limit(100);
  sendSuccess(res, 200, 'Assigned complaints fetched', { complaints: items.map(redactForStaff) });
});

export const setAvailability = asyncHandler(async (req, res) => {
  const { status } = req.body; // available | offline
  if (req.user.workerStatus === 'busy') throw new ApiError(409, 'You have active assignments. Complete them before changing availability.');
  const update = { workerStatus: status, isOnline: status === 'available', lastSeen: new Date() };
  const unset = {};
  if (status === 'available') { unset.leaveFrom = 1; unset.leaveTo = 1; unset.leaveReason = 1; } // ending leave early
  await User.updateOne({ _id: req.user._id }, { $set: update, ...(Object.keys(unset).length && { $unset: unset }) });
  sendSuccess(res, 200, `You are now ${status}`, { workerStatus: status });
});

export const applyLeave = asyncHandler(async (req, res) => {
  const { leaveFrom, leaveTo, reason } = req.body;
  const from = new Date(leaveFrom); const to = new Date(leaveTo);
  if (to < from) throw new ApiError(422, 'leaveTo must be on or after leaveFrom');
  if (to < new Date()) throw new ApiError(422, 'Leave period is already over');
  const active = await Complaint.exists({ assignedWorker: req.user._id, status: { $in: ACTIVE_WORK_STATUSES } });
  if (active) throw new ApiError(409, 'You have active assignments. Ask your officer to reassign them before applying for leave.');

  const onLeaveNow = from <= new Date();
  await User.updateOne({ _id: req.user._id }, {
    leaveFrom: from, leaveTo: to, leaveReason: reason,
    ...(onLeaveNow && { workerStatus: 'emergency_leave', isOnline: false }),
  });
  await logAudit({ actorId: req.user._id, actorType: 'worker', entityType: 'User', entityId: req.user._id, action: 'LEAVE_APPLIED', description: `Leave ${leaveFrom} to ${leaveTo}: ${reason}` });
  sendSuccess(res, 200, 'Leave recorded. You will not receive assignments during this period.', { leaveFrom: from, leaveTo: to, workerStatus: onLeaveNow ? 'emergency_leave' : req.user.workerStatus });
});

export const startWork = asyncHandler(async (req, res) => {
  const c = await mine(req);
  const updated = await transitionStatus(c, 'In_Progress', { actor: req.user, description: 'Worker started work' });
  sendSuccess(res, 200, 'Work started', { status: updated.status });
});

export const completeWork = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'A completion photo (workImage) is required');
  const c = await mine(req);
  if (c.status !== 'In_Progress') throw new ApiError(409, 'Start the work first (status must be In_Progress)');
  const repairVerification = await verifyRepair(c, req.file, req.body);
  const [workImage] = await uploadImages([req.file], 'sahayak/work-completion');
  const updated = await transitionStatus(c, 'Completed', {
    actor: req.user, description: req.body.note || 'Work completed with photo evidence', set: { workImage, completedAt: new Date(), repairVerification, citizenConfirmation: null },
  });
  if (updated.assignedOfficer) {
    await notifyUser({ userId: updated.assignedOfficer, complaintId: updated._id, type: 'status_update', title: 'Work completed', message: `${updated.ticketId} is ready for your verification.` });
  }
  sendSuccess(res, 200, 'Marked as completed. Awaiting officer verification.', { status: updated.status });
});

export const salary = asyncHandler(async (req, res) => {
  const jobs = await Complaint.find({ assignedWorker: req.user._id, amount: { $gt: 0 }, status: { $in: ['Completed', 'Resolved'] } })
    .select('ticketId amount salaryPaid status completedAt').sort('-completedAt').limit(100).lean();
  const sum = (arr) => arr.reduce((t, j) => t + j.amount, 0);
  sendSuccess(res, 200, 'Salary summary fetched', {
    balance: req.user.balance,
    totalPaid: sum(jobs.filter((j) => j.salaryPaid)),
    totalPending: sum(jobs.filter((j) => !j.salaryPaid)),
    jobs,
  });
});
