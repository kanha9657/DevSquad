import mongoose from 'mongoose';
import Complaint from '../models/complaint.model.js';
import Incident from '../models/incident.model.js';
import User from '../models/user.model.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess, getPagination, paginationMeta } from '../utils/apiResponse.js';
import { logAudit } from '../services/audit.service.js';
import { notifyUser } from '../services/notification.service.js';

import {
  transitionStatus, fanOutIncidentStatus, officerScope, redactForStaff, isSensitive, deadlineFromSla, TRANSITIONS,
} from '../services/complaint.service.js';
import Category from '../models/category.model.js';
import { officerReport } from '../services/agno.service.js';
import { triggerWebhook } from '../services/webhook.service.js';

const scoped = async (req) => {
  const c = await Complaint.findOne({ _id: req.params.id, ...officerScope(req.user) });
  if (!c) throw new ApiError(404, 'Complaint not found'); // 404 (not 403) avoids leaking existence
  return c;
};

export const listComplaints = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = { ...officerScope(req.user) };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.priority) filter.priority = req.query.priority;
  if (req.query.flagged === 'true') filter['aiAssessment.requiresHumanReview'] = true;

  const [items, total] = await Promise.all([
    Complaint.find(filter).populate('citizenId', 'username').populate('categoryId', 'name').populate('assignedWorker', 'username')
      .sort('-createdAt').skip(skip).limit(limit),
    Complaint.countDocuments(filter),
  ]);
  sendSuccess(res, 200, 'Complaints fetched', { complaints: items.map(redactForStaff), pagination: paginationMeta(page, limit, total) });
});

export const getComplaint = asyncHandler(async (req, res) => {
  const c = await Complaint.findOne({ _id: req.params.id, ...officerScope(req.user) })
    .populate('citizenId', 'username').populate('categoryId', 'name isSensitive identityHiding')
    .populate('assignedWorker', 'username workerStatus').populate('assignedOfficer', 'username').populate('incidentId', 'incidentId totalComplaints status')
    .select('+repairVerification');
  if (!c) throw new ApiError(404, 'Complaint not found');

  sendSuccess(res, 200, 'Complaint fetched', { complaint: redactForStaff(c) });
});

export const approve = asyncHandler(async (req, res) => {
  const c = await scoped(req);
  const category = await Category.findById(c.categoryId).select('slaHours');
  const set = {
    approvedAt: new Date(),
    assignedOfficer: req.user._id,
    deadline: req.body.deadline ? new Date(req.body.deadline) : deadlineFromSla(c.aiAssessment?.slaDays ? c.aiAssessment.slaDays * 24 : category?.slaHours),
  };
  if (req.body.priority) set.priority = req.body.priority;
  if (req.body.amount !== undefined) set.amount = req.body.amount;
  const updated = await transitionStatus(c, 'Approved', { actor: req.user, description: req.body.note || 'Approved by officer', set });
  sendSuccess(res, 200, 'Complaint approved', { status: updated.status, deadline: updated.deadline });
});

export const reject = asyncHandler(async (req, res) => {
  const c = await scoped(req);
  const updated = await transitionStatus(c, 'Rejected', {
    actor: req.user, description: `Rejected: ${req.body.reason}`,
    set: { rejectReason: req.body.reason, assignedOfficer: req.user._id },
  });
  sendSuccess(res, 200, 'Complaint rejected', { status: updated.status });
});

export const assign = asyncHandler(async (req, res) => {
  const c = await scoped(req);

  if (!['Approved', 'Reopened', 'Assigned', 'In_Progress'].includes(c.status)) {
    throw new ApiError(409, `Cannot assign a complaint in status ${c.status}`);
  }

  const now = new Date();

  // Atomically claim an available worker of the same department
  const worker = await User.findOneAndUpdate(
    {
      _id: req.body.workerId,
      role: 'worker',
      departmentId: c.departmentId,
      isBlocked: false,
      workerStatus: 'available',
      $or: [
        { leaveFrom: null },
        { leaveTo: null },
        { leaveTo: { $lt: now } },
        { leaveFrom: { $gt: now } },
      ],
    },
    { workerStatus: 'busy' },
    { new: true }
  );

  if (!worker) {
    throw new ApiError(
      409,
      'Worker is unavailable, on leave, or not part of this complaint\'s department'
    );
  }

  const previousWorker = c.assignedWorker;

  const set = {
    assignedWorker: worker._id,
    assignedOfficer: req.user._id,
  };

  if (req.body.deadline) set.deadline = new Date(req.body.deadline);
  if (req.body.amount !== undefined) set.amount = req.body.amount;
  if (req.body.priority) set.priority = req.body.priority;

  try {
    let updated;

    if (c.status === 'Assigned') {
      // Reassignment: status remains Assigned
      updated = await Complaint.findOneAndUpdate(
        { _id: c._id, status: 'Assigned' },
        { $set: set },
        { new: true }
      );

      if (!updated) {
        throw new ApiError(409, 'Complaint changed during assignment. Retry.');
      }

      await logAudit({
        actorId: req.user._id,
        actorType: req.user.role,
        complaintId: c._id,
        action: 'WORKER_REASSIGNED',
        previousStatus: 'Assigned',
        newStatus: 'Assigned',
        description: `Reassigned to ${worker.username}`,
      });

      // Webhook for reassignment only
      await triggerWebhook('complaint.assigned', {
        ticketId: updated.ticketId,
        status: updated.status,
        departmentId: updated.departmentId,
        assignedOfficer: updated.assignedOfficer,
        assignedWorker: updated.assignedWorker,
      });

    } else {
      // First assignment: transitionStatus() already triggers complaint.assigned
      updated = await transitionStatus(c, 'Assigned', {
        actor: req.user,
        description: `Assigned to worker ${worker.username}`,
        set,
      });
    }

    // Release previous worker if reassigned
    if (
      previousWorker &&
      String(previousWorker) !== String(worker._id)
    ) {
      await User.updateOne(
        { _id: previousWorker, workerStatus: 'busy' },
        { workerStatus: 'available' }
      );
    }

    // Notify newly assigned worker
    await notifyUser({
      userId: worker._id,
      complaintId: c._id,
      type: 'worker_assignment',
      title: 'New assignment',
      message: `You have been assigned complaint ${c.ticketId}.`,
      sendMail: true,
    });

    sendSuccess(res, 200, 'Complaint assigned', {
      status: updated.status,
      assignedWorker: worker._id,
    });

  } catch (err) {
    // Release newly claimed worker if assignment fails
    await User.updateOne(
      { _id: worker._id, workerStatus: 'busy' },
      { workerStatus: 'available' }
    );

    throw err;
  }
});

/** Generic validated transition for officer-driven steps (verify, send back, resolve dispute, reopen...). */
export const updateStatus = asyncHandler(async (req, res) => {
  const c = await scoped(req);
  const { status, note } = req.body;
  if (['Assigned', 'Approved', 'Rejected'].includes(status)) {
    throw new ApiError(422, `Use the dedicated approve/reject/assign endpoints for ${status}`);
  }
  const allowedNext = Object.keys(TRANSITIONS[c.status] || {});
  if (!allowedNext.includes(status)) throw new ApiError(409, `Invalid transition ${c.status} -> ${status}. Allowed: ${allowedNext.join(', ') || 'none'}`);
  const set = {};
  if (status === 'Resolved' && c.status === 'Completed') {
    const check = await Complaint.findById(c._id).select('+repairVerification').lean();
    if (check?.repairVerification && check.repairVerification.outcome !== 'NO_RED_FLAGS' && !note?.trim()) {
      throw new ApiError(422, 'This repair evidence is flagged. Add a note explaining why you accept it.');
    }
    // No answer is not agreement: the officer must say what the decision rests on.
    if (c.citizenConfirmation?.answer !== 'yes' && !note?.trim()) {
      throw new ApiError(422, 'The citizen has not confirmed the repair. Add a note explaining why you resolve it.');
    }
    set.completedAt = c.completedAt || new Date();
  }
  const updated = await transitionStatus(c, status, { actor: req.user, description: note, set });
  sendSuccess(res, 200, 'Status updated', { status: updated.status });
});

export const analytics = asyncHandler(async (req, res) => {
  const match = officerScope(req.user);
  const now = new Date();
  const [byStatus, byPriority, rating, resolution, overdue, incidents] = await Promise.all([
    Complaint.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Complaint.aggregate([{ $match: match }, { $group: { _id: '$priority', count: { $sum: 1 } } }]),
    Complaint.aggregate([{ $match: { ...match, rated: true } }, { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } }]),
    Complaint.aggregate([
      { $match: { ...match, status: 'Resolved', completedAt: { $exists: true } } },
      { $group: { _id: null, avgHours: { $avg: { $divide: [{ $subtract: ['$completedAt', '$createdAt'] }, 3600000] } } } },
    ]),
    Complaint.countDocuments({ ...match, deadline: { $lt: now }, status: { $in: ['Approved', 'Assigned', 'In_Progress', 'Reopened'] } }),
    Incident.countDocuments(req.user.role === 'admin' ? {} : { departmentId: req.user.departmentId, status: 'Open' }),
  ]);
  sendSuccess(res, 200, 'Analytics fetched', {
    byStatus: Object.fromEntries(byStatus.map((x) => [x._id, x.count])),
    byPriority: Object.fromEntries(byPriority.map((x) => [x._id, x.count])),
    averageRating: rating[0]?.avg ?? null,
    ratedCount: rating[0]?.count ?? 0,
    averageResolutionHours: resolution[0]?.avgHours ?? null,
    overdue,
    openIncidents: incidents,
  });
});

export const getHotspots = asyncHandler(async (req, res) => {
  const days = Number(req.query.days) || 30;
  const minCount = Number(req.query.minCount) || 2;
  const precision = Number(req.query.precision) || 2; // 2 ≈ ~1.1 km grid, 3 ≈ ~110 m grid

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const match = {
    ...officerScope(req.user),
    createdAt: { $gte: since },
    'location.latitude': { $type: 'number' },
    'location.longitude': { $type: 'number' },
  };

  if (req.query.status) {
    match.status = req.query.status;
  }

  const [hotspotsRaw, pointsRaw] = await Promise.all([
    Complaint.aggregate([
      { $match: match },
      {
        $lookup: {
          from: 'categories',
          localField: 'categoryId',
          foreignField: '_id',
          as: 'category',
        },
      },
      {
        $addFields: {
          categoryName: {
            $ifNull: [{ $arrayElemAt: ['$category.name', 0] }, 'Uncategorized'],
          },
          gridLat: { $round: ['$location.latitude', precision] },
          gridLng: { $round: ['$location.longitude', precision] },
        },
      },
      {
        $group: {
          _id: { lat: '$gridLat', lng: '$gridLng' },
          count: { $sum: 1 },
          avgLat: { $avg: '$location.latitude' },
          avgLng: { $avg: '$location.longitude' },
          categories: { $addToSet: '$categoryName' },
          tickets: { $push: '$ticketId' },
        },
      },
      { $match: { count: { $gte: minCount } } },
      { $sort: { count: -1 } },
      {
        $project: {
          _id: 0,
          center: {
            latitude: { $round: ['$avgLat', 5] },
            longitude: { $round: ['$avgLng', 5] },
          },
          count: 1,
          severity: {
            $switch: {
              branches: [
                { case: { $gte: ['$count', 5] }, then: 'high' },
                { case: { $gte: ['$count', 3] }, then: 'medium' },
              ],
              default: 'low',
            },
          },
          categories: 1,
          tickets: { $slice: ['$tickets', 10] },
        },
      },
    ]),

    Complaint.find(match)
      .select('ticketId status priority location.latitude location.longitude location.address')
      .sort('-createdAt')
      .limit(500)
      .lean(),
  ]);

  const points = pointsRaw.map((c) => ({
    id: c._id,
    ticketId: c.ticketId,
    latitude: c.location.latitude,
    longitude: c.location.longitude,
    address: c.location.address || null,
    status: c.status,
    priority: c.priority,
  }));

  sendSuccess(res, 200, 'Hotspots fetched', {
    hotspots: hotspotsRaw,
    points,
  });
});

export const listIncidents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = req.user.role === 'admin' ? {} : { departmentId: req.user.departmentId };
  const [items, total] = await Promise.all([
    Incident.find(filter).select('-complaintIds').sort('-updatedAt').skip(skip).limit(limit).lean(),
    Incident.countDocuments(filter),
  ]);
  sendSuccess(res, 200, 'Incidents fetched', { incidents: items, pagination: paginationMeta(page, limit, total) });
});

export const getIncident = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id, ...(req.user.role === 'admin' ? {} : { departmentId: req.user.departmentId }) };
  const incident = await Incident.findOne(filter).lean();
  if (!incident) throw new ApiError(404, 'Incident not found');
  // Affected locations + individual tickets (no citizen identity)
  const complaints = await Complaint.find({ _id: { $in: incident.complaintIds } })
    .select('ticketId status priority location.address location.latitude location.longitude createdAt').limit(200).lean();
  const locations = [...new Set(complaints.map((c) => c.location?.address || (c.location?.latitude != null ? `${c.location.latitude.toFixed(4)}, ${c.location.longitude.toFixed(4)}` : '')).filter(Boolean))];
  delete incident.complaintIds;
  sendSuccess(res, 200, 'Incident fetched', { incident, affectedLocations: locations, complaints });
});

export const updateIncidentStatus = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin' && !req.user.departmentId) {
    throw new ApiError(403, 'Your account has no department');
  }
  const scope = req.user.role === 'admin' ? {} : { departmentId: req.user.departmentId };
  const incident = await Incident.findOne({ _id: req.params.id, ...scope }).select('_id');
  if (!incident) throw new ApiError(404, 'Incident not found');

  const result = await fanOutIncidentStatus(incident._id, req.body.status, {
    actor: req.user,
    note: req.body.note || '',
  });
  sendSuccess(res, 200, 'Incident status updated', result);
});

// Workers that an officer can assign. Officers only see their own department.
export const listWorkers = asyncHandler(async (req, res) => {
  const departmentId = req.user.role === 'admin' ? req.query.departmentId : req.user.departmentId;
  if (req.user.role !== 'admin' && !departmentId) throw new ApiError(403, 'Your account has no department');
  const filter = { role: 'worker', isBlocked: false, ...(departmentId ? { departmentId } : {}) };
  const workers = await User.find(filter).select('username workerStatus departmentId').sort('username').limit(200).lean();
  sendSuccess(res, 200, 'Workers fetched', { workers });
});

// AI-generated Officer Assistant Report (metrics + Markdown + SLA deadline warnings)
export const getOfficerReport = asyncHandler(async (req, res) => {
  const filter = { ...officerScope(req.user) };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.priority) filter.priority = req.query.priority;

  const docs = await Complaint.find(filter)
    .populate('categoryId', 'name')
    .populate('departmentId', 'name')
    .populate('assignedOfficer', 'username')
    .sort('-createdAt')
    .limit(200)
    .lean();

  // Map MongoDB fields to the exact shape officer_assistant_agent.py expects (no citizen PII)
  const complaints = docs.map((c) => ({
    complaint_id: c.ticketId || String(c._id),
    description: c.description || c.title || 'Unavailable',
    category: c.categoryId?.name || 'Unavailable',
    locality: c.location?.address || 'Unavailable',
    responsible_department: c.departmentId?.name || 'Unavailable',
    default_assignee: c.assignedOfficer?.username || 'Unavailable',
    priority: c.priority || 'Unavailable',
    status: c.status || 'Unavailable',
    submitted_at: c.createdAt ? new Date(c.createdAt).toISOString() : null,
    resolved_at: c.completedAt ? new Date(c.completedAt).toISOString() : null,
    sla_deadline: c.deadline ? new Date(c.deadline).toISOString() : null,
  }));

  const report = await officerReport({ complaints });
  sendSuccess(res, 200, 'Officer report generated', report);
});
