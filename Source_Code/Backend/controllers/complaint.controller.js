import axios from 'axios';

import Complaint from '../models/complaint.model.js';
import Category from '../models/category.model.js';
import AuditLog from '../models/auditLog.model.js';
import User from '../models/user.model.js';

import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import generateTicketId from '../utils/generateTicketId.js';

import {
  sendSuccess,
  getPagination,
  paginationMeta,
} from '../utils/apiResponse.js';

import { uploadImages } from '../config/cloudinary.js';
import { logAudit } from '../services/audit.service.js';
import { notifyUser } from '../services/notification.service.js';
import { processComplaintAI, transitionStatus } from '../services/complaint.service.js';
import { disputeAndReopen, getComplaintTimeline } from '../services/escalation.service.js';
import { MAX_DISPUTES, REWARD_POINTS_PER_RATING } from '../config/constants.js';
import { triggerWebhook } from '../services/webhook.service.js';
import { previewComplaint } from '../services/agno.service.js';
import * as agno from '../services/agno.service.js';
import logger from '../utils/logger.js';

// --------------------------------------------------
// COMMON HELPERS
// --------------------------------------------------

const ownComplaint = async (req, extra = {}) => {
  const complaint = await Complaint.findOne({
    _id: req.params.id,
    citizenId: req.user._id,
    ...extra,
  });

  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }

  return complaint;
};

const validateDescription = (description) => {
  if (typeof description !== 'string') {
    throw new ApiError(400, 'Please enter a valid complaint description');
  }

  const trimmed = description.trim();

  if (trimmed.length < 10) {
    throw new ApiError(
      400,
      'Please describe your problem in at least 10 characters'
    );
  }

  if (trimmed.length > 2000) {
    throw new ApiError(
      400,
      'Problem description cannot exceed 2000 characters'
    );
  }

  return trimmed;
};

const getAIBaseUrl = () => {
  const url = process.env.AI_SERVICE_URL?.trim();

  if (!url) {
    throw new ApiError(503, 'AI_SERVICE_URL is not configured');
  }

  return url.replace(/\/+$/, '');
};

const getAIHeaders = () => {
  const apiKey = process.env.AI_SERVICE_API_KEY;

  if (!apiKey) {
    throw new ApiError(503, 'AI service API key is not configured');
  }

  return {
    'x-service-api-key': apiKey,
    'Content-Type': 'application/json',
  };
};

// Helper: distance in meters between two GPS points (Haversine formula)
function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (degrees) => (degrees * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) ** 2;

  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// --------------------------------------------------
// GET ACTIVE CATEGORIES
// --------------------------------------------------

export const listCategories = asyncHandler(async (_req, res) => {
  const categories = await Category.find({ isActive: true })
    .select('name description')
    .sort('name')
    .lean();

  sendSuccess(res, 200, 'Categories fetched', {
    categories,
  });
});

// --------------------------------------------------
// VALIDATE COMPLAINT
// --------------------------------------------------

export const validateComplaint = asyncHandler(async (req, res) => {
  const originalDescription = validateDescription(req.body.description);

  const normalized = originalDescription
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = normalized.split(' ').filter(Boolean);
  const uniqueWords = new Set(words);
  const compactText = normalized.replace(/\s/g, '');

  const hasRepeatedPattern = /^(.{1,4})\1{2,}$/.test(compactText);
  const hasRepeatedWord =
    words.length >= 3 && uniqueWords.size === 1;

  const letterCount = (normalized.match(/\p{L}/gu) || []).length;
  const latinCount = (normalized.match(/[a-z]/g) || []).length;
  const vowelCount = (normalized.match(/[aeiou]/g) || []).length;

  // Also checked here so greetings are refused when the AI service is down.
  const greetingOnly = words.length <= 6 && words.every((w) =>
    /^(hi+|hello|hey+|namaste|namaskar|good|morning|afternoon|evening|night|thanks|thank|you|ok|okay|bye|test|testing|how|are|sir|madam|there|नमस्ते|नमस्कार|धन्यवाद)$/u.test(w)
  );

  const suspiciousText =
    greetingOnly ||
    hasRepeatedPattern ||
    hasRepeatedWord ||
    letterCount < 3 ||
    (latinCount >= 10 && vowelCount / latinCount > 0.85);

  if (suspiciousText) {
    return sendSuccess(res, 200, 'Invalid complaint text', {
      isValid: false,
      inputQuality: 'invalid',
      categoryStatus: 'not_checked',
      message:
        'Please enter a meaningful description of a genuine civic problem.',
      categories: [],
    });
  }

  // Fetch active categories from MongoDB.
  const categories = await Category.find({
    isActive: true,
  })
    .select('name description')
    .sort('name')
    .lean();

  if (!categories.length) {
    throw new ApiError(503, 'No active complaint categories are currently configured.');
  }

  // Call AI classifier.
  let aiResult;

  try {
    aiResult = await agno.previewComplaint(originalDescription);
  } catch (error) {
    logger.error(`Pre-submission AI classification failed: ${error.message}`);

    // AI failure must not reject a genuine complaint.
    return sendSuccess(res, 200, 'Manual category selection required', {
      isValid: true,
      inputQuality: 'valid',
      categoryStatus: 'needs_review',
      message:
        'Automatic category detection is temporarily unavailable. Your complaint is valid. Please select a category.',
      matchedCategory: null,
      categories,
    });
  }

  logger.info(
    `[VALIDATE] ai status=${aiResult?.status} category=${aiResult?.category || '-'} id=${aiResult?.category_id || '-'} confidence=${aiResult?.confidence_level || '-'}`
  );

  const manualChoice = (categoryStatus, message) =>
    sendSuccess(res, 200, 'Manual category selection required', {
      isValid: true,
      inputQuality: 'valid',
      categoryStatus,
      message,
      matchedCategory: null,
      categories,
    });

  if (aiResult?.status === 'invalid') {
    return sendSuccess(res, 200, 'Invalid complaint text', {
      isValid: false,
      inputQuality: 'invalid',
      categoryStatus: 'not_checked',
      message:
        'This does not look like a civic problem. Please describe what is wrong and where.',
      categories: [],
    });
  }

  if (aiResult?.status === 'needs_clarification') {
    return manualChoice(
      'needs_clarification',
      'Please add what exactly is wrong. You can edit your text, or choose a category to continue.'
    );
  }

  if (aiResult?.status === 'error') {
    return manualChoice(
      'needs_review',
      'Automatic category detection is unavailable right now. Please select a category.'
    );
  }

  // Handle AI no-match
  if (
    aiResult?.status === 'no_match' ||
    aiResult?.classification_status === 'no_match'
  ) {
    return sendSuccess(res, 200, 'No matching category found', {
      isValid: true,
      inputQuality: 'valid',
      categoryStatus: 'no_match',
      message:
        'Your complaint is valid, but we could not automatically identify its category. Please select one.',
      matchedCategory: null,
      categories,
    });
  }

  const aiCategoryId = aiResult?.category_id;
  const aiCategoryName = aiResult?.category;

  let matchedCategory = null;

  if (aiCategoryId) {
    matchedCategory = categories.find(
      (category) =>
        category._id.toString() === String(aiCategoryId)
    ) || null;
  }

  // Fallback: exact case-insensitive category name matching.
  if (!matchedCategory && aiCategoryName) {
    const target = String(aiCategoryName).trim().toLowerCase();
    matchedCategory = categories.find(
      (category) =>
        category.name.trim().toLowerCase() === target
    ) || null;

    // Secondary fallback: normalized substring match (handles e.g. "Water" vs "Water Supply")
    if (!matchedCategory && target.length >= 3) {
      matchedCategory = categories.find((category) => {
        const catName = category.name.trim().toLowerCase();
        return catName.includes(target) || target.includes(catName);
      }) || null;
    }
  }

  if (!matchedCategory) {
    return sendSuccess(res, 200, 'Manual category selection required', {
      isValid: true,
      inputQuality: 'valid',
      categoryStatus: 'no_match',
      message:
        'We could not match the AI result with an active category. Please select a category.',
      matchedCategory: null,
      categories,
    });
  }

  return sendSuccess(res, 200, 'Complaint category identified', {
    isValid: true,
    inputQuality: 'valid',
    categoryStatus: 'matched',
    message: 'Your complaint category was identified successfully.',
    matchedCategory: {
      _id: matchedCategory._id,
      name: matchedCategory.name,
      description: matchedCategory.description,
    },
    categories,
  });
});

// --------------------------------------------------
// DRAFT COMPLAINT
// --------------------------------------------------

export const draftComplaint = asyncHandler(async (req, res) => {
  const description = validateDescription(req.body.description);
  const { latitude, longitude } = req.body;

  const parsedLatitude =
    latitude !== undefined && latitude !== '' ? Number(latitude) : undefined;
  const parsedLongitude =
    longitude !== undefined && longitude !== '' ? Number(longitude) : undefined;

  const hasCoords = Number.isFinite(parsedLatitude) && Number.isFinite(parsedLongitude);
  const address = hasCoords ? await reverseGeocode(parsedLatitude, parsedLongitude) : null;

  const location = hasCoords
    ? { latitude: parsedLatitude, longitude: parsedLongitude, ...(address ? { address } : {}) }
    : null;

  try {
    const aiUrl = `${getAIBaseUrl()}/format`;

    const { data } = await axios.post(
      aiUrl,
      {
        description,
        location,
      },
      {
        headers: getAIHeaders(),
        timeout: 60000,
      }
    );

    const formattedDescription =
      typeof data?.formattedDescription === 'string' &&
      data.formattedDescription.trim()
        ? data.formattedDescription.trim()
        : description;

    return sendSuccess(res, 200, 'Complaint drafted', {
      formattedDescription,
      address,
      usedFallback: false,
    });
  } catch (error) {
    logger.warn(`draftComplaint fallback: ${error.message}`);

    const locLine = address
      ? `Location: ${address}.`
      : hasCoords
        ? `Location: GPS ${parsedLatitude.toFixed(5)}, ${parsedLongitude.toFixed(5)}.`
        : 'Location: Not provided.';

    const structuredFallback = [
      `Issue Reported: ${description}`,
      locLine,
      'Request: Kindly inspect the issue and take prompt corrective action.',
    ].join('\n');

    return sendSuccess(res, 200, 'Complaint drafted (structured fallback)', {
      formattedDescription: structuredFallback,
      address,
      usedFallback: true,
    });
  }
});

// --------------------------------------------------
// TRANSCRIBE AUDIO
// --------------------------------------------------

export const transcribeComplaintAudio = asyncHandler(async (req, res) => {
  if (!req.file || !req.file.buffer?.length) {
    throw new ApiError(
      400,
      'Please upload or record an audio file (max 5 MB).'
    );
  }

  const aiBaseUrl = getAIBaseUrl();

  const form = new FormData();

  const mime = req.file.mimetype || 'audio/webm';
  const filename = req.file.originalname || 'complaint.webm';

  form.append(
    'file',
    new Blob([req.file.buffer], { type: mime }),
    filename
  );

  const requestedLang = String(req.body?.language || '')
    .trim()
    .toLowerCase()
    .split('-')[0];

  if (['en', 'hi', 'mr'].includes(requestedLang)) {
    form.append('language', requestedLang);
  }

  let response;

  try {
    response = await fetch(`${aiBaseUrl}/transcribe`, {
      method: 'POST',
      headers: {
        'x-service-api-key': process.env.AI_SERVICE_API_KEY,
      },
      body: form,
      signal: AbortSignal.timeout(65000),
    });
  } catch (error) {
    logger.error(`Audio transcription proxy failed: ${error.message}`);
    throw new ApiError(
      502,
      `AI transcription service unreachable: ${error.message}`
    );
  }

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError(
      response.status === 400 ? 400 : 502,
      body?.detail || 'Audio transcription failed.'
    );
  }

  return sendSuccess(res, 200, 'Audio transcribed successfully', {
    text: String(body?.text || '').trim(),
    language: body?.language || null,
  });
});

// --------------------------------------------------
// REVERSE GEOCODING
// --------------------------------------------------

async function reverseGeocode(lat, lng) {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
      {
        headers: {
          'User-Agent': 'RedressalSystem/1.0',
        },
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    return data.display_name || null;
  } catch (error) {
    logger.warn(`Reverse geocoding failed: ${error.message}`);
    return null;
  }
}

// --------------------------------------------------
// CREATE COMPLAINT
// --------------------------------------------------

export const createComplaint = asyncHandler(async (req, res) => {
  const {
    description,
    latitude,
    longitude,
    mobileNumber,
    categoryId,
    clientRequestId: rawRequestId,
  } = req.body;

  const clientRequestId = /^[\w-]{8,64}$/.test(rawRequestId || '')
    ? rawRequestId
    : undefined;

  const findSaved = () =>
    Complaint.findOne({
      citizenId: req.user._id,
      clientRequestId,
    });

  const sendSaved = (saved) =>
    sendSuccess(res, 200, 'Complaint already submitted', {
      id: saved._id,
      ticketId: saved.ticketId,
      status: saved.status,
      alreadySubmitted: true,
    });

  if (clientRequestId) {
    const saved = await findSaved();
    if (saved) return sendSaved(saved);
  }

  const originalDescription = validateDescription(description);

  let selectedCategory = null;

  if (categoryId) {
    if (!/^[a-f\d]{24}$/i.test(String(categoryId))) {
      throw new ApiError(400, 'Invalid complaint category ID');
    }

    selectedCategory = await Category.findOne({
      _id: categoryId,
      isActive: true,
    });

    if (!selectedCategory) {
      throw new ApiError(
        400,
        'Please select a valid active complaint category'
      );
    }
  }

  const parsedLatitude =
    latitude !== undefined && latitude !== '' ? Number(latitude) : undefined;
  const parsedLongitude =
    longitude !== undefined && longitude !== '' ? Number(longitude) : undefined;

  if (
    parsedLatitude !== undefined &&
    (!Number.isFinite(parsedLatitude) || parsedLatitude < -90 || parsedLatitude > 90)
  ) {
    throw new ApiError(400, 'Invalid GPS latitude');
  }

  if (
    parsedLongitude !== undefined &&
    (!Number.isFinite(parsedLongitude) || parsedLongitude < -180 || parsedLongitude > 180)
  ) {
    throw new ApiError(400, 'Invalid GPS longitude');
  }

  if (
    (parsedLatitude === undefined && parsedLongitude !== undefined) ||
    (parsedLatitude !== undefined && parsedLongitude === undefined)
  ) {
    throw new ApiError(400, 'Both GPS latitude and longitude are required');
  }

  const address =
    parsedLatitude !== undefined && parsedLongitude !== undefined
      ? await reverseGeocode(parsedLatitude, parsedLongitude)
      : null;

  const images = req.files?.length
    ? await uploadImages(req.files, 'sahayak/complaints')
    : [];

  let finalDescription = originalDescription;
  let detectedLanguage = 'en';
  let wasTranslated = false;

  try {
    const tx = await agno.translate({ description: originalDescription });
    if (tx?.translated_complaint) {
      finalDescription = tx.translated_complaint.trim();
      detectedLanguage = tx.detected_language || 'en';
      wasTranslated = Boolean(tx.was_translated);
    }
  } catch (error) {
    logger.warn(`Pre-DB translation skipped: ${error.message}`);
  }

  const ticketId = await generateTicketId();

  let complaint;
  try {
    complaint = await Complaint.create({
      clientRequestId,
      ticketId,
      citizenId: req.user._id,
      categoryId: selectedCategory?._id || null,
      description: finalDescription,
      images,
      location: {
        ...(parsedLatitude !== undefined && { latitude: parsedLatitude }),
        ...(parsedLongitude !== undefined && { longitude: parsedLongitude }),
        ...(address && { address }),
      },
      mobileNumber: mobileNumber || req.user.mobileNumber,
      status: 'Submitted',
      aiAssessment: {
        originalDescription,
        translatedDescription: wasTranslated ? finalDescription : null,
        detectedLanguage,
        wasTranslated,
      },
    });
  } catch (error) {
    if (error?.code === 11000 && clientRequestId) {
      const saved = await findSaved();
      if (saved) return sendSaved(saved);
    }
    throw error;
  }

  await logAudit({
    actorId: req.user._id,
    actorType: 'citizen',
    complaintId: complaint._id,
    action: 'COMPLAINT_CREATED',
    newStatus: 'Submitted',
    description: `Complaint ${ticketId} submitted`,
  });

  await notifyUser({
    userId: req.user._id,
    complaintId: complaint._id,
    type: 'complaint_submitted',
    title: 'Complaint submitted',
    message: `Your complaint has been registered with ticket ID ${ticketId}.`,
    sendMail: true,
  });

  // AI processing remains advisory and does not block submission.
  processComplaintAI(complaint._id).catch((error) => {
    logger.error(
      `processComplaintAI crashed for ${ticketId}: ${
        error.stack || error.message
      }`
    );
  });

  return sendSuccess(res, 201, 'Complaint submitted successfully', {
    id: complaint._id,
    ticketId,
    status: complaint.status,
  });
});

// --------------------------------------------------
// GET MY COMPLAINTS
// --------------------------------------------------

export const getMyComplaints = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = { citizenId: req.user._id };

  if (req.query.status) {
    filter.status = req.query.status;
  }

  const [items, total] = await Promise.all([
    Complaint.find(filter)
      .populate('categoryId', 'name')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .lean(),
    Complaint.countDocuments(filter),
  ]);

  return sendSuccess(res, 200, 'Complaints fetched', {
    complaints: items,
    pagination: paginationMeta(page, limit, total),
  });
});

// --------------------------------------------------
// GET SINGLE COMPLAINT
// --------------------------------------------------

export const getComplaint = asyncHandler(async (req, res) => {
  const complaint = await Complaint.findOne({
    _id: req.params.id,
    citizenId: req.user._id,
  })
    .populate('categoryId', 'name')
    .populate('departmentId', 'name contactEmail contactNumber');

  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }

  sendSuccess(res, 200, 'Complaint fetched', {
    complaint,
  });
});

// --------------------------------------------------
// TRACK COMPLAINT
// --------------------------------------------------

export const trackComplaint = asyncHandler(async (req, res) => {
  const complaint = await Complaint.findOne({
    ticketId: req.params.ticketId,
    citizenId: req.user._id,
  })
    .select('ticketId status priority createdAt updatedAt deadline rejectReason rated')
    .lean();

  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }

  sendSuccess(res, 200, 'Complaint status fetched', {
    complaint,
  });
});

// --------------------------------------------------
// COMPLAINT HISTORY & ESCALATION TIMELINE
// --------------------------------------------------

export const getHistory = asyncHandler(async (req, res) => {
  const complaint = await ownComplaint(req);

  const history = await AuditLog.find({
    complaintId: complaint._id,
    action: {
      $in: ['COMPLAINT_CREATED', 'STATUS_CHANGED', 'INCIDENT_LINKED', 'RATED'],
    },
  })
    .select('action previousStatus newStatus description actorType createdAt')
    .sort('createdAt')
    .limit(200)
    .lean();

  sendSuccess(res, 200, 'History fetched', {
    history,
  });
});

export const getTimeline = asyncHandler(async (req, res) => {
  await ownComplaint(req);

  const timeline = await getComplaintTimeline(req.params.id);
  sendSuccess(res, 200, 'Escalation timeline fetched', { timeline });
});

// --------------------------------------------------
// DISPUTE COMPLAINT
// --------------------------------------------------

export const disputeComplaint = asyncHandler(async (req, res) => {
  const complaint = await ownComplaint(req);
  const { reason } = req.body;

  if (!['Resolved', 'Rejected'].includes(complaint.status)) {
    throw new ApiError(
      409,
      'Only resolved or rejected complaints can be disputed'
    );
  }

  if (complaint.disputeCount >= MAX_DISPUTES) {
    throw new ApiError(
      409,
      'Maximum number of disputes reached for this complaint'
    );
  }

  // Extension 07: Reopen the same grievance ID and escalate one level
  // (Duty Officer -> Supervisor -> Senior Officer / Admin), bump priority,
  // set next deadline, preserve original age/evidence/history, and notify new owner.
  const result = await disputeAndReopen({
    complaintId: complaint._id,
    citizenId: req.user._id,
    reason,
  });

  const updated = result.complaint;

  return sendSuccess(
    res,
    200,
    'Dispute submitted. Case reopened and escalated under the same ticket ID.',
    {
      ticketId: updated.ticketId,
      status: updated.status,
      priority: updated.priority,
      escalationLevel: updated.escalationLevel,
      escalationRoleLabel: updated.escalationRoleLabel,
      deadline: updated.deadline,
      handoffBrief: result.handoffBrief,
      handoffMode: result.handoffMode,
    }
  );
});

// --------------------------------------------------
// CITIZEN REPAIR CONFIRMATION
// --------------------------------------------------

export const confirmRepair = asyncHandler(async (req, res) => {
  const { answer, comment } = req.body;

  if (!['yes', 'no', 'not_sure'].includes(answer)) {
    throw new ApiError(400, 'Please provide a valid answer');
  }

  const updated = await Complaint.findOneAndUpdate(
    {
      _id: req.params.id,
      citizenId: req.user._id,
      status: 'Completed',
      citizenConfirmation: null,
    },
    {
      $set: {
        citizenConfirmation: {
          answer,
          comment,
          answeredAt: new Date(),
        },
      },
    },
    { new: true, runValidators: true }
  );

  if (!updated) {
    await ownComplaint(req);
    throw new ApiError(409, 'This repair is not waiting for your confirmation');
  }

  await logAudit({
    actorId: req.user._id,
    actorType: 'citizen',
    complaintId: updated._id,
    action: 'CITIZEN_REPAIR_CONFIRMATION',
    description: `Citizen answered: ${answer}`,
  });

  if (updated.assignedOfficer) {
    await notifyUser({
      userId: updated.assignedOfficer,
      complaintId: updated._id,
      type: 'status_update',
      title:
        answer === 'no'
          ? 'Citizen says work is not done'
          : 'Citizen answered on repair',
      message: `${updated.ticketId}: citizen answered "${answer}". Please review.`,
    });
  }

  sendSuccess(
    res,
    200,
    'Thank you. An officer will review your answer.',
    {
      answer,
    }
  );
});

// --------------------------------------------------
// RATE COMPLAINT
// --------------------------------------------------

export const rateComplaint = asyncHandler(async (req, res) => {
  const { rating, feedback } = req.body;

  if (!Number.isInteger(Number(rating)) || Number(rating) < 1 || Number(rating) > 5) {
    throw new ApiError(400, 'Rating must be between 1 and 5');
  }

  const updated = await Complaint.findOneAndUpdate(
    {
      _id: req.params.id,
      citizenId: req.user._id,
      status: 'Resolved',
      rated: false,
    },
    {
      $set: {
        rating: Number(rating),
        feedback,
        rated: true,
      },
    },
    {
      new: true,
    }
  );

  if (!updated) {
    const exists = await Complaint.exists({
      _id: req.params.id,
      citizenId: req.user._id,
    });
    if (!exists) {
      throw new ApiError(404, 'Complaint not found');
    }

    throw new ApiError(409, 'Only resolved complaints that have not been rated can be rated');
  }

  await User.updateOne(
    { _id: req.user._id },
    { $inc: { rewardPoints: REWARD_POINTS_PER_RATING } }
  );

  await logAudit({
    actorId: req.user._id,
    actorType: 'citizen',
    complaintId: updated._id,
    action: 'RATED',
    description: `Rated ${rating}/5`,
  });

  return sendSuccess(res, 200, 'Thank you for your feedback', {
    rating: updated.rating,
    rewardPointsEarned: REWARD_POINTS_PER_RATING,
  });
});

// --- Extension 01: Live Policy & Schema Changes ---
export const reevaluateComplaint = asyncHandler(async (req, res) => {
  const complaint = await Complaint.findById(req.params.id).populate('categoryId', 'name');

  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }

  const rawCategory =
    complaint.aiAssessment?.category ||
    complaint.categoryId?.name ||
    'general';

  const categoryKey = String(rawCategory)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');

  const aiUrl = `${getAIBaseUrl()}/policy/re-evaluate`;

  let result;

  try {
    const { data } = await axios.post(
      aiUrl,
      {
        case_id: complaint._id.toString(),
        category: categoryKey,
        created_at: complaint.createdAt.toISOString(),
        current_policy_version: complaint.policyVersion || 'v1',
      },
      {
        headers: getAIHeaders(),
        timeout: 15000,
      }
    );

    result = data;
  } catch (error) {
    const status = error.response?.status || 502;
    const message =
      error.response?.data?.detail ||
      `Policy re-evaluation failed: ${error.message}`;

    logger.error(message);
    throw new ApiError(status, message);
  }

  if (result.updated) {
    const parsedDeadline = result.new_deadline
      ? new Date(result.new_deadline)
      : complaint.deadline;

    const previousVersion = complaint.policyVersion || 'v1';

    complaint.policyVersion = result.new_policy_version;
    complaint.followUpQuestion = result.new_question || '';

    complaint.deadline = Number.isNaN(parsedDeadline?.getTime())
      ? complaint.deadline
      : parsedDeadline;

    if (!complaint.aiAssessment) {
      complaint.aiAssessment = {};
    }

    complaint.aiAssessment.departmentRecommendation =
      result.new_department;

    complaint.policyHistory.push({
      version: result.new_policy_version,
      previousVersion,
      departmentRecommendation: result.new_department,
      deadline: complaint.deadline,
      followUpQuestion: complaint.followUpQuestion,
      appliedAt: new Date(),
    });

    await complaint.save();

    await logAudit({
      actorId: req.user?._id,
      actorType: req.user?.role || 'system',
      complaintId: complaint._id,
      action: 'POLICY_REEVALUATED',
      description: `Policy updated from ${previousVersion} to ${result.new_policy_version}`,
    });
  }

  return sendSuccess(
    res,
    200,
    result.updated
      ? 'Complaint re-evaluated with live policy'
      : result.message,
    {
      result,
      complaint: {
        id: complaint._id,
        ticketId: complaint.ticketId,
        policyVersion: complaint.policyVersion,
        departmentRecommendation:
          complaint.aiAssessment?.departmentRecommendation,
        deadline: complaint.deadline,
        followUpQuestion: complaint.followUpQuestion,
        policyHistory: complaint.policyHistory,
      },
    }
  );
});

// --- Extension 06: Recurring Hotspot & Root Cause Detection ---
export const detectHotspot = asyncHandler(async (req, res) => {
  const { radiusMeters = 500, days = 30, minCount = 3 } = req.query;

  const complaint = await Complaint.findById(
    req.params.complaintId
  ).populate('categoryId', 'name');

  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }

  const lat =
    complaint.location?.latitude ??
    complaint.location?.geo?.coordinates?.[1];

  const lng =
    complaint.location?.longitude ??
    complaint.location?.geo?.coordinates?.[0];

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new ApiError(
      400,
      'Complaint does not have GPS coordinates for hotspot detection'
    );
  }

  const sinceDate = new Date(
    Date.now() - days * 24 * 60 * 60 * 1000
  );

  const categoryName =
    complaint.aiAssessment?.category ||
    complaint.categoryId?.name ||
    'general';

  const candidates = await Complaint.find({
    _id: { $ne: complaint._id },
    createdAt: { $gte: sinceDate },
    $or: [
      ...(complaint.categoryId
        ? [{ categoryId: complaint.categoryId._id }]
        : []),
      { 'aiAssessment.category': categoryName },
    ],
  })
    .select('ticketId description createdAt location')
    .limit(200)
    .lean();

  const nearbyComplaints = [
    {
      ticketId: complaint.ticketId,
      description: complaint.description,
      createdAt: complaint.createdAt,
    },
    ...candidates.filter((item) => {
      const candidateLat =
        item.location?.latitude ??
        item.location?.geo?.coordinates?.[1];

      const candidateLng =
        item.location?.longitude ??
        item.location?.geo?.coordinates?.[0];

      if (
        !Number.isFinite(candidateLat) ||
        !Number.isFinite(candidateLng)
      ) {
        return false;
      }

      return (
        distanceMeters(lat, lng, candidateLat, candidateLng) <=
        radiusMeters
      );
    }),
  ];

  if (nearbyComplaints.length < minCount) {
    return sendSuccess(res, 200, 'Not a recurring hotspot', {
      isHotspot: false,
      complaintCount: nearbyComplaints.length,
      threshold: minCount,
    });
  }

  const aiUrl = `${getAIBaseUrl()}/hotspot/analyze-root-cause`;

  let analysis;

  try {
    const { data } = await axios.post(
      aiUrl,
      {
        category: categoryName,
        location_label:
          complaint.location?.address || `${lat}, ${lng}`,
        complaints: nearbyComplaints.slice(0, 20).map((item) => ({
          ticket_id: item.ticketId,
          description: item.description,
          created_at: item.createdAt?.toISOString?.() || null,
        })),
      },
      {
        headers: getAIHeaders(),
        timeout: 60000,
      }
    );

    analysis = data;
  } catch (error) {
    const status = error.response?.status || 502;

    const message =
      error.response?.data?.detail ||
      `Hotspot analysis failed: ${error.message}`;

    logger.error(message);
    throw new ApiError(status, message);
  }

  return sendSuccess(res, 200, 'Recurring hotspot detected', {
    isHotspot: true,
    complaintCount: nearbyComplaints.length,
    tickets: nearbyComplaints
      .slice(0, 20)
      .map((item) => item.ticketId),
    analysis,
  });
});