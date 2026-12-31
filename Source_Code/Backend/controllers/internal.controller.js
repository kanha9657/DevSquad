import dayjs from 'dayjs';
import mongoose from 'mongoose';
import Complaint from '../models/complaint.model.js';
import Category from '../models/category.model.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { applyAiResult } from '../services/complaint.service.js';
import { logAudit } from '../services/audit.service.js';

/**
 * Internal endpoints used BY the Python/Agno service (authenticated with x-service-api-key).
 * They give the AI controlled, read-mostly access to Node's data so Python never touches MongoDB.
 */

// Official category policies (source of truth for AI; LLM must not invent rules)
export const policies = asyncHandler(async (_req, res) => {
  const categories = await Category.find({ isActive: true })
    .select('name description departmentId defaultPriority slaHours isSensitive identityHiding autoResolveAllowed requiresHumanReview')
    .populate('departmentId', 'name').lean();
  sendSuccess(res, 200, 'Policies fetched', { categories });
});

// Async/webhook style delivery of an analysis result. Same validation as the synchronous path.
export const analyzeResult = asyncHandler(async (req, res) => {
  const { complaintId, success, data } = req.body;
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) throw new ApiError(404, 'Complaint not found');
  if (!['AI_Processing', 'Pending_Review'].includes(complaint.status)) throw new ApiError(409, `Complaint is ${complaint.status}; AI results no longer accepted`);
  const ai = await applyAiResult(complaint, { success, data });
  sendSuccess(res, 200, 'AI result stored', { priority: ai.priority, confidence: ai.confidence });
});

// Candidate complaints for similarity search (no citizen PII returned)
export const duplicateCandidates = asyncHandler(async (req, res) => {
  const { complaintId, categoryId, departmentId, district, locality, sinceDays = 30 } = req.body;
  const filter = {
    createdAt: { $gte: dayjs().subtract(Math.min(sinceDays, 365), 'day').toDate() },
    // Sensitive narratives are never sent to the model as comparison records.
    'aiAssessment.isSensitive': { $ne: true },
    'aiAssessment.identityHiding': { $ne: true },
  };
  if (categoryId) filter.categoryId = categoryId;
  if (departmentId) filter.departmentId = departmentId;
  if (district) filter['location.district'] = district;
  if (locality) filter['location.locality'] = locality;
  if (complaintId) filter._id = { $ne: complaintId };
  const complaints = await Complaint.find(filter)
    .select('description language location.district location.locality status incidentId createdAt').sort('-createdAt').limit(100).lean();
  sendSuccess(res, 200, 'Candidates fetched', { complaints });
});

// Historical resolution statistics to feed SLA prediction
export const slaStats = asyncHandler(async (req, res) => {
  const { categoryId, departmentId } = req.body;
  const match = { status: 'Resolved', completedAt: { $exists: true } };
  if (categoryId) match.categoryId = new mongoose.Types.ObjectId(categoryId);
  if (departmentId) match.departmentId = new mongoose.Types.ObjectId(departmentId);
  const [hist, open, category] = await Promise.all([
    Complaint.aggregate([{ $match: match }, { $group: { _id: null, avgHours: { $avg: { $divide: [{ $subtract: ['$completedAt', '$createdAt'] }, 3600000] } }, count: { $sum: 1 } } }]),
    Complaint.countDocuments({ ...(departmentId && { departmentId }), status: { $in: ['Pending_Review', 'Approved', 'Assigned', 'In_Progress', 'Reopened'] } }),
    categoryId ? Category.findById(categoryId).select('slaHours').lean() : null,
  ]);
  sendSuccess(res, 200, 'SLA stats fetched', {
    categorySlaHours: category?.slaHours ?? null, historicalAvgHours: hist[0]?.avgHours ?? null, resolvedSamples: hist[0]?.count ?? 0, openWorkload: open,
  });
});

// Strictly allow-listed actions. AI may NEVER reject, approve, assign or close.
const ALLOWED_ACTIONS = { flag_human_review: true };
export const executeAction = asyncHandler(async (req, res) => {
  const { complaintId, action, reason } = req.body;
  if (!ALLOWED_ACTIONS[action]) throw new ApiError(422, `Action '${action}' is not permitted for the AI service`);
  const c = await Complaint.findByIdAndUpdate(complaintId, { $set: { 'aiAssessment.requiresHumanReview': true } }, { new: true });
  if (!c) throw new ApiError(404, 'Complaint not found');
  await logAudit({ actorType: 'ai', complaintId: c._id, action: 'AI_FLAGGED_HUMAN_REVIEW', description: reason || 'Flagged by AI', source: 'ai' });
  sendSuccess(res, 200, 'Complaint flagged for human review');
});