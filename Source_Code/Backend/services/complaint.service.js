import GrievanceTask from '../models/grievanceTask.model.js';

import dayjs from 'dayjs';

import Complaint from '../models/complaint.model.js';
import Incident from '../models/incident.model.js';
import User from '../models/user.model.js';
import Category from '../models/category.model.js';

import ApiError from '../utils/ApiError.js';
import logger from '../utils/logger.js';
import { generateIncidentId } from '../utils/generateTicketId.js';
import { withTransaction, sessionOpt } from '../utils/withTransaction.js';

import { logAudit } from './audit.service.js';
import {
  notifyUser,
  notifyDepartmentOfficers,
  notifyCentralReviewers,
} from './notification.service.js';

import * as agno from './agno.service.js';
import { AI_MIN_CONFIDENCE } from '../config/constants.js';

const TIME_WINDOW_HOURS = 72;
const GEO_RADIUS_METERS = 500;
const COMPOSITE_LINK_THRESHOLD = 0.78;

// ----------------------------------------------------
// STATUS WORKFLOW
// ----------------------------------------------------

export const TRANSITIONS = {
  Submitted: {
    AI_Processing: ['system'],
    Pending_Review: ['system'],
  },

  AI_Processing: {
    Pending_Review: ['system'],
    Approved: ['system'],
    Assigned: ['system'],
  },

  Pending_Review: {
    Approved: ['officer', 'admin', 'system'],
    Assigned: ['officer', 'admin', 'system'],
    Rejected: ['officer', 'admin'],
  },

  Approved: {
    Assigned: ['officer', 'admin', 'system'],
    Rejected: ['officer', 'admin'],
  },

  Assigned: {
    In_Progress: ['worker', 'officer', 'admin'],
  },

  In_Progress: {
    Completed: ['worker'],
    Assigned: ['officer', 'admin'],
  },

  Completed: {
    Resolved: ['officer', 'admin'],
    In_Progress: ['officer', 'admin'],
  },

  Resolved: {
    Disputed: ['citizen'],
  },

  Rejected: {
    Disputed: ['citizen'],
  },

  Disputed: {
    Reopened: ['officer', 'admin'],
    Resolved: ['officer', 'admin'],
    Rejected: ['officer', 'admin'],
  },

  Reopened: {
    Assigned: ['officer', 'admin'],
    Pending_Review: ['officer', 'admin'],
    In_Progress: ['officer', 'admin', 'worker'],
  },
};

const STATUS_NOTICE = {
  Pending_Review: [
    'status_update',
    'Complaint under review',
    'is awaiting officer review.',
  ],
  Approved: [
    'status_update',
    'Complaint approved',
    'has been approved and will be assigned shortly.',
  ],
  Assigned: [
    'complaint_assigned',
    'Complaint assigned',
    'has been assigned for resolution.',
  ],
  In_Progress: [
    'status_update',
    'Work in progress',
    'is now being worked on.',
  ],
  Completed: [
    'complaint_completed',
    'Work completed',
    'work is reported complete. Please open the complaint and tell us if the problem is really fixed.',
  ],
  Resolved: [
    'complaint_completed',
    'Complaint resolved',
    'has been resolved.',
  ],
  Rejected: [
    'complaint_rejected',
    'Complaint rejected',
    'has been rejected.',
  ],
  Disputed: [
    'dispute_update',
    'Dispute received',
    'has been received and will be reviewed by an officer.',
  ],
  Reopened: [
    'dispute_update',
    'Complaint reopened',
    'has been reopened following your dispute.',
  ],
};

const EMAIL_STATUSES = new Set([
  'Resolved',
  'Rejected',
  'Reopened',
  'Assigned',
]);

// ----------------------------------------------------
// GENERAL HELPERS
// ----------------------------------------------------

const isOnLeave = (worker, now = new Date()) =>
  worker.leaveFrom &&
  worker.leaveTo &&
  worker.leaveFrom <= now &&
  worker.leaveTo >= now;

export const deadlineFromSla = (slaDays, startDate = new Date()) => {
  const days = Number(slaDays);

  if (!Number.isFinite(days) || days < 0) {
    return null;
  }

  return dayjs(startDate).add(days, 'day').toDate();
};

export const officerScope = (user) => {
  if (user.role === 'admin') return {};

  const or = [{ assignedOfficer: user._id }];

  if (user.departmentId) {
    or.push({ departmentId: user.departmentId });
  }

  return { $or: or };
};

export const redactForStaff = (complaint) => {
  const result =
    typeof complaint.toObject === 'function'
      ? complaint.toObject()
      : { ...complaint };

  if (result.aiAssessment?.identityHiding) {
    delete result.citizenId;
    delete result.mobileNumber;
    result.identityProtected = true;
  }

  return result;
};

export const isSensitive = (complaint) =>
  Boolean(
    complaint.aiAssessment?.isSensitive ||
    complaint.aiAssessment?.identityHiding
  );

export const isWorkerAssignable = (worker) =>
  worker.role === 'worker' &&
  !worker.isBlocked &&
  worker.workerStatus === 'available' &&
  !isOnLeave(worker);

// ----------------------------------------------------
// GEO DISTANCE
// ----------------------------------------------------

function haversineMeters([lng1, lat1], [lng2, lat2]) {
  const R = 6371000;

  const toRad = (degrees) => (degrees * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2;

  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ----------------------------------------------------
// WORKER SALARY
// ----------------------------------------------------

const runSideEffects = async (complaint, from, to) => {
  if (!complaint.assignedWorker) return;

  const now = new Date();

  if (from === 'In_Progress' && to === 'Completed') {
    await User.updateOne(
      {
        _id: complaint.assignedWorker,
        workerStatus: 'busy',
      },
      {
        workerStatus: 'available',
      }
    );
  }

  if (from === 'Completed' && to === 'In_Progress') {
    await User.updateOne(
      {
        _id: complaint.assignedWorker,
        workerStatus: 'available',
        $or: [
          { leaveTo: null },
          { leaveTo: { $lt: now } },
        ],
      },
      {
        workerStatus: 'busy',
      }
    );
  }

  if (to === 'Resolved') {
    await creditWorkerSalary(complaint);
  }
};

export const creditWorkerSalary = async (complaint) => {
  if (!complaint.assignedWorker || !(complaint.amount > 0)) {
    return;
  }

  const credited = await withTransaction(async (session) => {
    const options = sessionOpt(session);

    const result = await Complaint.updateOne(
      {
        _id: complaint._id,
        salaryPaid: false,
      },
      {
        $set: { salaryPaid: true },
      },
      options
    );

    if (result.modifiedCount === 0) {
      return false;
    }

    await User.updateOne(
      { _id: complaint.assignedWorker },
      {
        $inc: { balance: complaint.amount },
      },
      options
    );

    return true;
  });

  if (credited) {
    await logAudit({
      actorType: 'system',
      complaintId: complaint._id,
      entityType: 'Salary',
      entityId: complaint.assignedWorker,
      action: 'SALARY_CREDITED',
      description: `Credited ${complaint.amount} to worker balance`,
      source: 'system',
    });
  }
};

// ----------------------------------------------------
// STATUS TRANSITION
// ----------------------------------------------------

export const transitionStatus = async (
  complaint,
  newStatus,
  {
    actor = null,
    description = '',
    set = {},
    source = 'api',
    policyRule,
  } = {}
) => {
  const previousStatus = complaint.status;
  const allowedRoles = TRANSITIONS[previousStatus]?.[newStatus];

  if (!allowedRoles) {
    throw new ApiError(
      409,
      `Invalid status transition: ${previousStatus} -> ${newStatus}`
    );
  }

  // A grievance stays open until every linked department task is completed.
  if (newStatus === 'Resolved' && await GrievanceTask.exists({ complaintId: complaint._id, status: { $ne: 'Completed' } })) {
    throw new ApiError(409, 'Complete all department tasks before resolving this grievance');
  }

  const role = actor ? actor.role : 'system';

  if (!allowedRoles.includes(role)) {
    throw new ApiError(
      403,
      `Role '${role}' cannot change status ${previousStatus} -> ${newStatus}`
    );
  }

  const updated = await Complaint.findOneAndUpdate(
    {
      _id: complaint._id,
      status: previousStatus,
    },
    {
      $set: {
        status: newStatus,
        ...set,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!updated) {
    throw new ApiError(
      409,
      'Complaint was modified by another request. Reload and retry.'
    );
  }

  await logAudit({
    actorId: actor?._id,
    actorType: role,
    complaintId: updated._id,
    action: 'STATUS_CHANGED',
    previousStatus,
    newStatus,
    description:
      description ||
      `Status changed ${previousStatus} -> ${newStatus}`,
    source,
    policyRule,
  });

  await runSideEffects(updated, previousStatus, newStatus);

  const notice = STATUS_NOTICE[newStatus];

  if (notice) {
    const [type, title, tail] = notice;

    const extra =
      newStatus === 'Rejected' && updated.rejectReason
        ? ` Reason: ${updated.rejectReason}`
        : '';

    await notifyUser({
      userId: updated.citizenId,
      complaintId: updated._id,
      type,
      title,
      message: `Your complaint ${updated.ticketId} ${tail}${extra}`,
      sendMail: EMAIL_STATUSES.has(newStatus),
    });
  }

  if (newStatus === 'Disputed') {
    await notifyDepartmentOfficers({
      departmentId: updated.departmentId,
      assignedOfficer: updated.assignedOfficer,
      complaintId: updated._id,
      type: 'dispute_update',
      title: 'Complaint disputed',
      message: `Citizen disputed ${updated.ticketId}. Review required.`,
    });
  }

  return updated;
};

// ----------------------------------------------------
// DUPLICATE CANDIDATES
// ----------------------------------------------------

export const findDuplicateCandidates = async (
  complaint,
  limit = 20
) => {
  const createdAt = complaint.createdAt || new Date();

  const windowStart = new Date(
    createdAt.getTime() - TIME_WINDOW_HOURS * 3600 * 1000
  );

  const hasGeo =
    Array.isArray(complaint.location?.geo?.coordinates) &&
    complaint.location.geo.coordinates.length === 2;

  const query = {
    _id: { $ne: complaint._id },
    createdAt: { $gte: windowStart },
    status: { $ne: 'Rejected' },

    ...(hasGeo && {
      'location.geo': {
        $nearSphere: {
          $geometry: complaint.location.geo,
          $maxDistance: GEO_RADIUS_METERS,
        },
      },
    }),
  };

  return Complaint.find(query)
    .select(
      '_id ticketId incidentId departmentId categoryId description createdAt location'
    )
    .limit(limit)
    .lean();
};

// ----------------------------------------------------
// INCIDENT GROUPING
// Zero Silent Drops: tickets remain independent.
// ----------------------------------------------------

export const groupIntoIncident = async (
  complaint,
  candidates,
  summary
) => {
  const hasGeo =
    Array.isArray(complaint.location?.geo?.coordinates) &&
    complaint.location.geo.coordinates.length === 2;

  const valid = [];

  for (const candidate of candidates || []) {
    const candidateId = candidate.complaintId || candidate._id;

    if (
      !candidateId ||
      String(candidateId) === String(complaint._id)
    ) {
      continue;
    }

    const found = await Complaint.findById(candidateId).select(
      '_id ticketId incidentId departmentId categoryId location createdAt'
    );

    if (!found) continue;

    const rawScore = Number(
      candidate.similarity ?? candidate.semanticScore ?? 0
    );

    const semanticScore = Number.isFinite(rawScore)
      ? Math.min(1, Math.max(0, rawScore))
      : 0;

    let geoScore = 0;

    if (
      hasGeo &&
      Array.isArray(found.location?.geo?.coordinates) &&
      found.location.geo.coordinates.length === 2
    ) {
      const distance = haversineMeters(
        complaint.location.geo.coordinates,
        found.location.geo.coordinates
      );

      geoScore = Math.max(
        0,
        1 - distance / GEO_RADIUS_METERS
      );
    }

    const hoursApart =
      Math.abs(
        (complaint.createdAt || new Date()) -
        (found.createdAt || new Date())
      ) /
      (3600 * 1000);

    const timeScore = Math.max(
      0,
      1 - hoursApart / TIME_WINDOW_HOURS
    );

    const compositeScore = Number(
      (
        0.6 * semanticScore +
        0.25 * geoScore +
        0.15 * timeScore
      ).toFixed(3)
    );

    if (
      compositeScore >= COMPOSITE_LINK_THRESHOLD ||
      semanticScore >= 0.85
    ) {
      valid.push({
        found,
        semanticScore,
        geoScore,
        timeScore,
        compositeScore,
      });
    }
  }

  if (!valid.length) return null;

  valid.sort(
    (a, b) => b.compositeScore - a.compositeScore
  );

  const bestMatch = valid[0];
  const bestComplaint = bestMatch.found;

  let incident = bestComplaint.incidentId
    ? await Incident.findById(bestComplaint.incidentId)
    : null;

  if (!incident) {
    incident = await Incident.create({
      incidentId: await generateIncidentId(),
      title: (summary || 'Related civic complaints').slice(0, 200),
      description: summary || 'Related civic complaints',
      categoryId: complaint.categoryId,
      departmentId: complaint.departmentId,
      location: {
        address: complaint.location?.address,
      },
      complaintIds: [bestComplaint._id],
      totalComplaints: 1,
    });

    await Complaint.updateOne(
      { _id: bestComplaint._id },
      { $set: { incidentId: incident._id } }
    );
  }

  const clusteringPayload = {
    semanticScore: Number(
      bestMatch.semanticScore.toFixed(3)
    ),
    geoScore: Number(bestMatch.geoScore.toFixed(3)),
    timeScore: Number(bestMatch.timeScore.toFixed(3)),
    compositeScore: bestMatch.compositeScore,
    linkedAt: new Date(),
  };

  await Incident.updateOne(
    { _id: incident._id },
    {
      $addToSet: {
        complaintIds: complaint._id,
      },
    }
  );

  const refreshedIncident = await Incident.findById(incident._id);

  if (refreshedIncident) {
    refreshedIncident.totalComplaints =
      refreshedIncident.complaintIds.length;

    await refreshedIncident.save();
  }

  await Complaint.updateOne(
    { _id: bestComplaint._id },
    {
      $set: {
        incidentId: incident._id,
        clustering: clusteringPayload,
      },
    }
  );

  await Complaint.updateOne(
    { _id: complaint._id },
    {
      $set: {
        incidentId: incident._id,
        clustering: clusteringPayload,
      },
    }
  );

  await logAudit({
    actorType: 'ai',
    complaintId: complaint._id,
    action: 'INCIDENT_LINKED',
    description:
      `Linked to ${incident.incidentId} ` +
      `(semantic: ${bestMatch.semanticScore.toFixed(2)}, ` +
      `geo: ${bestMatch.geoScore.toFixed(2)}, ` +
      `time: ${bestMatch.timeScore.toFixed(2)}, ` +
      `composite: ${bestMatch.compositeScore.toFixed(2)}). ` +
      'Complaint kept as independent ticket.',
    source: 'ai',
    confidence: bestMatch.compositeScore,
  });

  return incident;
};

// ----------------------------------------------------
// AI CATEGORY ALIASES
// ----------------------------------------------------

const CATEGORY_ALIASES = {
  'roads and infrastructure': ['Roads'],
  'water supply': ['Water Supply', 'Water'],
  'street lighting and electricity': ['Electricity'],
  'sanitation and waste': ['Sanitation'],
};

const findConfiguredCategory = async (categoryName) => {
  const normalizedName = String(categoryName || '')
    .trim()
    .toLowerCase();

  if (!normalizedName) return null;

  const names = [
    categoryName,
    ...(CATEGORY_ALIASES[normalizedName] || []),
  ];

  for (const name of names) {
    const escapedName = String(name).replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&'
    );

    const category = await Category.findOne({
      name: {
        $regex: `^${escapedName}$`,
        $options: 'i',
      },
      isActive: true,
    });

    if (category) return category;
  }

  return null;
};

// ----------------------------------------------------
// AI RESULT PROCESSING
// ----------------------------------------------------

export const applyAiResult = async (
  complaint,
  rawResponse
) => {
  const ai = agno.validateAnalysisResponse(rawResponse);

  const assessment = ai.assessment || {};

  // --------------------------------------------------
  // 1. RAG NO-MATCH
  // --------------------------------------------------

  if (ai.status === 'no_match') {
    const reason = 'CATEGORY_NO_MATCH';

    await Complaint.updateOne(
      { _id: complaint._id },
      {
        $set: {
          categoryId: null,
          departmentId: null,

          aiAssessment: {
            status: 'needs_review',
            recommendation: 'REVIEW',
            recommendationReason:
              'No reliable category match was found.',

            requiresHumanReview: true,
            isSensitive: ai.sensitive === true,
            identityHiding: ai.identity_hiding === true,
            autoResolutionAllowed: false,

            pipelineStatus: 'partial',
            pipelineErrors: assessment.errors || [],

            reviewReasons: [
              ...(assessment.reviewReasons || []),
              reason,
            ],

            summary:
              'No matching category found. Officer review required.',

            missingInformation:
              assessment.missingInformation || [],

            model: 'agno',
            processedAt: new Date(),

            autoApproval: {
              eligible: false,
              reasons: [reason],
              executed: false,
              checkedAt: new Date(),
            },
          },
        },
      }
    );

    await logAudit({
      actorType: 'ai',
      complaintId: complaint._id,
      action: 'AI_CLASSIFICATION_NO_MATCH',
      source: 'ai',
      description:
        'No matching category found. Manual officer review required.',
    });

    complaint.categoryId = null;
    complaint.departmentId = null;

    logger.warn(
      `RAG no-match for ${complaint.ticketId}. Manual review required.`
    );

    return {
      ...ai,
      mongoCategoryId: null,
      requiresHumanReview: true,
      autoApprovalEligible: false,
    };
  }

  // --------------------------------------------------
  // 2. FIND CATEGORY IN MONGODB
  // --------------------------------------------------

  const category = await findConfiguredCategory(ai.category);

  if (!category) {
    const reason = 'MONGODB_CATEGORY_NOT_CONFIGURED';

    await Complaint.updateOne(
      { _id: complaint._id },
      {
        $set: {
          categoryId: null,
          departmentId: null,

          aiAssessment: {
            status: 'needs_review',
            category: ai.category,
            agnoCategoryId: ai.category_id,

            recommendation: 'REVIEW',
            recommendationReason:
              'AI category is not configured in MongoDB.',

            requiresHumanReview: true,
            isSensitive: Boolean(ai.sensitive),
            identityHiding: Boolean(ai.identity_hiding),
            autoResolutionAllowed: false,

            pipelineStatus:
              assessment.pipelineStatus || 'partial',

            pipelineErrors: assessment.errors || [],

            reviewReasons: [
              ...(assessment.reviewReasons || []),
              reason,
            ],

            summary:
              'Category mapping unavailable. Officer review required.',

            model: 'agno',
            processedAt: new Date(),

            autoApproval: {
              eligible: false,
              reasons: [reason],
              executed: false,
              checkedAt: new Date(),
            },
          },
        },
      }
    );

    await logAudit({
      actorType: 'ai',
      complaintId: complaint._id,
      action: 'AI_CATEGORY_MAPPING_FAILED',
      source: 'ai',
      description:
        `AI category "${ai.category}" is not configured in MongoDB.`,
    });

    complaint.categoryId = null;
    complaint.departmentId = null;

    return {
      ...ai,
      mongoCategoryId: null,
      requiresHumanReview: true,
      autoApprovalEligible: false,
    };
  }

  // --------------------------------------------------
  // 3. DETERMINISTIC POLICY GATEKEEPER
  // --------------------------------------------------

  const rawConfidence =
    rawResponse?.confidence ??
    ai.confidence ??
    assessment.confidence ??
    null;

  const confidence =
    typeof rawConfidence === 'number' &&
    Number.isFinite(rawConfidence)
      ? Math.min(1, Math.max(0, rawConfidence))
      : null;

  const meetsConfidence =
    confidence !== null &&
    confidence >= AI_MIN_CONFIDENCE;

  const sensitive =
    Boolean(ai.sensitive || category.isSensitive);

  const identityHiding =
    Boolean(ai.identity_hiding || category.identityHiding);

  const priorityValue = String(
    ai.default_priority || 'MEDIUM'
  ).toLowerCase();

  const urgencyValue = String(
    assessment.suggestedUrgency || ''
  ).toLowerCase();

  const isCriticalPriority =
    priorityValue === 'critical' ||
    priorityValue === 'urgent' ||
    urgencyValue === 'critical' ||
    urgencyValue === 'urgent';

  let requiresHumanReview = true;
  let autoResolutionAllowed = false;
  let policyRule;

  if (sensitive || identityHiding) {
    policyRule =
      'GATEKEEPER_BLOCK_SENSITIVE: Human review mandatory.';
  } else if (isCriticalPriority) {
    policyRule =
      `GATEKEEPER_CRITICAL_PRIORITY: Priority "${priorityValue.toUpperCase()}" requires officer review.`;
  } else if (!meetsConfidence) {
    policyRule =
      `GATEKEEPER_LOW_CONFIDENCE: ${confidence ?? 'N/A'} ` +
      `is below ${AI_MIN_CONFIDENCE}.`;
  } else {
    // Normal, non-sensitive, non-critical complaints (e.g., water/electricity outage)
    // are handled autonomously by the agent without blocking on officer review.
    requiresHumanReview = false;

    autoResolutionAllowed =
      Boolean(ai.auto_resolution_allowed);

    policyRule =
      `GATEKEEPER_AUTO_ELIGIBLE: Normal complaint (priority: ${priorityValue.toUpperCase()}, ` +
      `confidence: ${confidence.toFixed(2)}) — auto-assignment enabled.`;
  }

  const normalizedPriority =
    priorityValue.charAt(0).toUpperCase() +
    priorityValue.slice(1);

  const policy = {
    confidence,
    isSensitive: sensitive,
    identityHiding,
    requiresHumanReview,
    autoResolutionAllowed,
    policyRule,
  };

  // --------------------------------------------------
  // 4. DUPLICATE ANALYSIS
  // --------------------------------------------------

  const dbCandidates = await findDuplicateCandidates(complaint);

  const aiDuplicate =
    assessment.duplicate ||
    rawResponse?.duplicate ||
    null;

  const aiMatches = Array.isArray(aiDuplicate?.candidates)
    ? aiDuplicate.candidates
    : aiDuplicate?.best_match
      ? [aiDuplicate.best_match]
      : [];

  const semanticById = new Map(
    aiMatches
      .map((candidate) => [
        String(
          candidate.complaintId ||
          candidate._id ||
          candidate.id ||
          ''
        ),
        candidate,
      ])
      .filter(([id]) => id)
  );

  const seenIds = new Set();

  const duplicateCandidates = [
    ...dbCandidates.map((candidate) => {
      const id = String(candidate._id);
      seenIds.add(id);

      const semanticMatch = semanticById.get(id);

      return {
        complaintId: candidate._id,
        ticketId: candidate.ticketId,
        similarity: Number(
          semanticMatch?.similarity ??
          semanticMatch?.semanticScore ??
          0
        ),
      };
    }),

    ...aiMatches.filter((candidate) => {
      const id = String(
        candidate.complaintId ||
        candidate._id ||
        candidate.id ||
        ''
      );

      if (!id || seenIds.has(id)) return false;

      seenIds.add(id);
      return true;
    }),
  ];

  const safeDuplicateCandidates = policy.isSensitive
    ? []
    : duplicateCandidates;

  const semanticScores = safeDuplicateCandidates
    .map((candidate) =>
      Number(
        candidate.similarity ??
        candidate.semanticScore ??
        0
      )
    )
    .filter(Number.isFinite)
    .map((score) => Math.min(1, Math.max(0, score)));

  const duplicateProbability = semanticScores.length
    ? Math.max(...semanticScores)
    : 0;

  // --------------------------------------------------
  // 5. SAVE AI ASSESSMENT
  // --------------------------------------------------

  await Complaint.updateOne(
    { _id: complaint._id },
    {
      $set: {
        categoryId: category._id,
        departmentId: category.departmentId,
        priority: normalizedPriority,

        aiAssessment: {
          status: 'completed',

          category: ai.category,
          categoryId: category._id,
          agnoCategoryId: ai.category_id,
          subcategory: ai.subcategory,

          recommendation:
            assessment.recommendation || 'REVIEW',

          recommendationReason:
            assessment.recommendationReason || null,

          priority: normalizedPriority,
          confidence: policy.confidence,

          departmentRecommendation:
            ai.responsible_department,

          responsibleDepartmentId:
            ai.responsible_department_id,

          defaultAssignee: ai.default_assignee,
          slaDays: ai.sla_days,

          isSensitive: policy.isSensitive,
          identityHiding: policy.identityHiding,

          requiresHumanReview:
            policy.requiresHumanReview,

          autoResolutionAllowed:
            policy.autoResolutionAllowed,

          policyNote: ai.policy_note,
          reason: ai.reason,

          policyRule: policy.policyRule,

          pipelineStatus:
            assessment.pipelineStatus || 'partial',

          pipelineErrors: assessment.errors || [],
          reviewReasons: assessment.reviewReasons || [],

          summary: assessment.summary,

          missingInformation:
            assessment.missingInformation || [],

          suggestedUrgency: assessment.suggestedUrgency,
          triageRationale: assessment.triageRationale,

          duplicateProbability,
          duplicateStatus: aiDuplicate?.status,
          possibleDuplicate: aiDuplicate?.possible ?? false,
          duplicateRationale: aiDuplicate?.rationale,

          duplicateCandidates:
            safeDuplicateCandidates,

          historyStatus: assessment.historyStatus,
          similarCases: assessment.similarCases || [],

          slaEstimate: assessment.slaEstimate,
          sop: assessment.sop,

          evidence: assessment.sop?.policyIds || [],

          autoApproval: {
            eligible: false,
            reasons: ['AUTO_APPROVAL_NOT_IMPLEMENTED'],
            executed: false,
            checkedAt: new Date(),
          },

          model: 'agno',
          processedAt: new Date(),
        },
      },
    }
  );

  // --------------------------------------------------
  // 6. AUDIT LOG
  // --------------------------------------------------

  await logAudit({
    actorType: 'ai',
    complaintId: complaint._id,
    action: 'AI_ASSESSMENT',
    aiModel: 'agno',
    policyRule: policy.policyRule,
    source: 'ai',
    confidence: policy.confidence ?? undefined,

    description:
      `Agno classified complaint as "${ai.category}". ` +
      `Priority: "${normalizedPriority}". ` +
      `Human review: ${
        policy.requiresHumanReview ? 'REQUIRED' : 'NOT REQUIRED'
      }.`,
  });

  complaint.categoryId = category._id;
  complaint.departmentId = category.departmentId;

  // --------------------------------------------------
  // 7. LINK SIMILAR COMPLAINTS
  // --------------------------------------------------

  await groupIntoIncident(
    complaint,
    safeDuplicateCandidates,
    ai.reason || ''
  );

  // --------------------------------------------------
  // 8. AUTO-ASSIGN WORKER FOR NORMAL (NON-CRITICAL) COMPLAINTS
  // --------------------------------------------------

  let autoAssignedWorker = null;

  if (!policy.requiresHumanReview && !complaint.assignedWorker) {
    const now = new Date();
    const slaDays = Number(ai.sla_days);
    const deadlineDays = Number.isFinite(slaDays) && slaDays > 0 ? slaDays : 3;
    const deadline = dayjs(now).add(deadlineDays, 'day').toDate();

    const worker = await User.findOneAndUpdate(
      {
        role: 'worker',
        departmentId: category.departmentId,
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

    if (worker) {
      autoAssignedWorker = worker._id;

      await Complaint.updateOne(
        { _id: complaint._id },
        {
          $set: {
            status: 'Assigned',
            assignedWorker: worker._id,
            deadline,
            'aiAssessment.autoApproval': {
              eligible: true,
              reasons: ['NORMAL_NON_CRITICAL_AUTO_ASSIGNED'],
              executed: true,
              checkedAt: now,
            },
          },
        }
      );

      await logAudit({
        actorType: 'ai',
        complaintId: complaint._id,
        action: 'AI_AUTO_ASSIGNED',
        previousStatus: complaint.status,
        newStatus: 'Assigned',
        aiModel: 'agno',
        policyRule: policy.policyRule,
        source: 'ai',
        confidence: policy.confidence ?? undefined,
        description: `AI agent auto-assigned normal complaint to worker ${worker.username} (no officer review required).`,
      });

      await Promise.allSettled([
        notifyUser({
          userId: worker._id,
          complaintId: complaint._id,
          type: 'assignment',
          title: `New task assigned: ${complaint.ticketId}`,
          message: `Sahayak AI assigned a ${ai.category} complaint to you. Deadline: ${dayjs(deadline).format('DD MMM YYYY')}.`,
        }),
        notifyUser({
          userId: complaint.citizenId,
          complaintId: complaint._id,
          type: 'status_update',
          title: `Worker assigned for ${complaint.ticketId}`,
          message: `Your complaint has been automatically approved and assigned to ${worker.username} without waiting for officer review.`,
        }),
      ]);
    } else {
      await Complaint.updateOne(
        { _id: complaint._id },
        {
          $set: {
            status: 'Approved',
            deadline,
            'aiAssessment.autoApproval': {
              eligible: true,
              reasons: ['NORMAL_NON_CRITICAL_NO_AVAILABLE_WORKER'],
              executed: false,
              checkedAt: now,
            },
          },
        }
      );

      await logAudit({
        actorType: 'ai',
        complaintId: complaint._id,
        action: 'AI_AUTO_ASSIGN_NO_WORKER',
        previousStatus: complaint.status,
        newStatus: 'Approved',
        aiModel: 'agno',
        policyRule: policy.policyRule,
        source: 'ai',
        description: 'AI agent auto-approved normal complaint; no available worker found in department right now.',
      });
    }
  }

  return {
    ...ai,
    mongoCategoryId: category._id,
    policy,
    autoAssignedWorker,
  };
};

// ----------------------------------------------------
// INCIDENT STATUS FAN-OUT
// ----------------------------------------------------

export const fanOutIncidentStatus = async (
  incidentId,
  newStatus,
  { actor = null, note = '' } = {}
) => {
  const incident = await Incident.findById(incidentId);

  if (!incident) {
    throw new ApiError(404, 'Incident not found');
  }

  incident.status = newStatus;
  await incident.save();

  const linkedComplaints = await Complaint.find({
    incidentId: incident._id,
  });

  const updatedIds = [];

  for (const complaint of linkedComplaints) {
    if (
      complaint.status === 'Rejected' ||
      complaint.status === newStatus
    ) {
      continue;
    }

    const allowed = TRANSITIONS[complaint.status]?.[newStatus];

    if (allowed?.includes(actor ? actor.role : 'system')) {
      const updated = await transitionStatus(
        complaint,
        newStatus,
        {
          actor,
          description:
            `Updated via incident ${incident.incidentId}` +
            `${note ? `: ${note}` : ''}`,
          source: 'api',
        }
      );

      updatedIds.push(updated._id);
    } else {
      await logAudit({
        actorId: actor?._id,
        actorType: actor ? actor.role : 'system',
        complaintId: complaint._id,
        action: 'INCIDENT_STATUS_NOTED',

        description:
          `Root incident ${incident.incidentId} changed to ${newStatus}` +
          `${note ? `: ${note}` : ''}`,

        source: 'api',
      });

      await notifyUser({
        userId: complaint.citizenId,
        complaintId: complaint._id,
        type: 'status_update',
        title: `Update on ${complaint.ticketId}`,

        message:
          `Your complaint ${complaint.ticketId} ` +
          `(part of ${incident.incidentId}) has an update: ${newStatus}.`,

        sendMail: EMAIL_STATUSES.has(newStatus),
      });
    }
  }

  return {
    incident,
    updatedCount: updatedIds.length,
    totalLinked: linkedComplaints.length,
  };
};

// ----------------------------------------------------
// BACKGROUND AI PIPELINE
// ----------------------------------------------------

export const processComplaintAI = async (complaintId) => {
  let complaint = await Complaint.findById(complaintId);

  if (!complaint) return;

  if (complaint.status !== 'Submitted') {
    logger.warn(
      `Skipping AI processing for ${complaint.ticketId}: ` +
      `status is ${complaint.status}`
    );

    return;
  }

  complaint = await transitionStatus(
    complaint,
    'AI_Processing',
    {
      description: 'Sent to AI analysis',
      source: 'system',
    }
  );

  let processingError = null;

  try {
    const rawResponse = await agno.analyze({
      complaintId: String(complaint._id),

      description: complaint.description,

      location: {
        latitude: complaint.location?.latitude ?? null,
        longitude: complaint.location?.longitude ?? null,
      },
    });

    await applyAiResult(complaint, rawResponse);
  } catch (error) {
    processingError = error;

    logger.error(
      `AI analysis failed for ${complaint.ticketId}: ${error.message}`
    );

    await Complaint.updateOne(
      { _id: complaint._id },
      {
        $set: {
          'aiAssessment.status': 'failed',
          'aiAssessment.recommendation': 'REVIEW',

          'aiAssessment.recommendationReason':
            'AI processing failed. Officer review required.',

          'aiAssessment.requiresHumanReview': true,
          'aiAssessment.autoResolutionAllowed': false,

          'aiAssessment.autoApproval.eligible': false,
          'aiAssessment.autoApproval.executed': false,

          'aiAssessment.summary':
            'AI analysis unavailable; manual review required.',

          'aiAssessment.processedAt': new Date(),
        },
      }
    );

    await logAudit({
      actorType: 'system',
      complaintId: complaint._id,
      action: 'AI_ASSESSMENT_FAILED',
      description: error.message,
      source: 'system',
    });
  }

  // Always move AI-processed complaints to officer review.
  const fresh = await Complaint.findById(complaint._id);

  if (!fresh) return;

  if (fresh.status === 'Assigned' || fresh.status === 'Approved') {
    logger.info(
      `${fresh.ticketId} already auto-processed by AI agent (status: ${fresh.status}). Skipping officer review.`
    );

    return;
  }

  if (fresh.status !== 'AI_Processing') {
    logger.warn(
      `Cannot route ${fresh.ticketId} to review. ` +
      `Current status: ${fresh.status}`
    );

    return;
  }

  const reviewed = await transitionStatus(
    fresh,
    'Pending_Review',
    {
      description: processingError
        ? 'AI processing failed. Manual review required.'
        : 'AI processing completed. Awaiting officer review.',
      source: 'system',
    }
  );

  // Department known: notify department officers.
  if (reviewed.departmentId) {
    await notifyDepartmentOfficers({
      departmentId: reviewed.departmentId,
      complaintId: reviewed._id,
      type: 'new_complaint',
      title: 'New complaint for review',

      message:
        `${reviewed.ticketId} is awaiting review` +
        `${
          reviewed.aiAssessment?.requiresHumanReview
            ? ' (flagged for human review)'
            : ''
        }.`,
    });
  } else {
    // No mapped department: notify central reviewers.
    await notifyCentralReviewers({
      complaintId: reviewed._id,
      type: 'new_complaint',
      title: 'Complaint requires central review',

      message:
        `${reviewed.ticketId} has no mapped department. ` +
        'Manual classification and officer review required.',
    });
  }
};
