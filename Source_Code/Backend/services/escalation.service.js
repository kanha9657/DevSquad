import Complaint from '../models/complaint.model.js';
import User from '../models/user.model.js';
import { PRIORITIES } from '../config/constants.js';
import { logAudit } from './audit.service.js';
import {
  notifyUser,
  notifyDepartmentOfficers,
  notifyCentralReviewers,
} from './notification.service.js';
import { getNow } from '../utils/simClock.js';
import logger from '../utils/logger.js';

const OPEN_STATUSES = ['Submitted', 'Approved', 'Assigned', 'In_Progress', 'Disputed', 'Reopened'];

const LEVEL_LABELS = {
  1: 'Duty Officer',
  2: 'Supervisor',
  3: 'Senior Officer (Admin)',
};

// Default SLA window assigned when escalating to each level (hours).
const LEVEL_SLA_HOURS = {
  1: 48,
  2: 24,
  3: 12,
};

const nextPriority = (current) => {
  const idx = PRIORITIES.indexOf(current);
  if (idx === -1) return 'High';
  return PRIORITIES[Math.min(idx + 1, PRIORITIES.length - 1)];
};

const buildFallbackBrief = ({
  fromLevel,
  toLevel,
  humanIntervention,
  trigger,
  reason,
  priorityBefore,
  priorityAfter,
  ageHours,
  disputeCount,
  evidenceCount,
  hasWorkImage,
  nextDeadline,
}) => {
  const fromLabel = LEVEL_LABELS[fromLevel] || `Level ${fromLevel}`;
  const toLabel = humanIntervention
    ? 'Human Intervention Review'
    : LEVEL_LABELS[toLevel] || `Level ${toLevel}`;
  const triggerText =
    trigger === 'dispute'
      ? 'Citizen disputed the resolution'
      : `SLA deadline missed at ${fromLabel} level`;
  const nextStep = humanIntervention
    ? 'Immediate executive review required; all automated escalation levels are exhausted.'
    : `Review prior evidence and resolve before ${nextDeadline ? nextDeadline.toISOString() : 'the new deadline'}.`;

  return [
    `- Trigger: ${triggerText} (${reason || 'No additional reason provided'}).`,
    `- Path: ${fromLabel} -> ${toLabel} | Priority: ${priorityBefore} -> ${priorityAfter}.`,
    `- Case Context: Original age ${ageHours.toFixed(1)}h, disputes=${disputeCount}, evidence=${evidenceCount} image(s), repair photo=${hasWorkImage ? 'yes' : 'no'}.`,
    `- Suggested Next Step: ${nextStep}`,
  ].join('\n');
};

/**
 * Calls the advisory Escalation Handoff Agent (ai-service /escalation-brief).
 * Never throws: if the AI service is offline or slow, falls back cleanly to a template brief
 * so deterministic SLA escalations always succeed.
 */
const fetchHandoffBrief = async (payload) => {
  const fallback = {
    brief: buildFallbackBrief({
      ...payload,
      nextDeadline: payload.nextDeadline ? new Date(payload.nextDeadline) : null,
    }),
    mode: 'template',
  };

  if (!process.env.AI_SERVICE_URL || !process.env.AI_SERVICE_API_KEY) {
    return fallback;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${process.env.AI_SERVICE_URL}/escalation-brief`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-service-api-key': process.env.AI_SERVICE_API_KEY,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      logger.warn(`Escalation brief HTTP ${res.status}; using fallback template`);
      return fallback;
    }

    const data = await res.json();
    if (data?.brief) {
      return {
        brief: String(data.brief).trim(),
        mode: data.mode === 'llm' ? 'llm' : 'template',
      };
    }
    return fallback;
  } catch (err) {
    logger.warn(`Escalation brief unavailable (${err.message}); using fallback template`);
    return fallback;
  }
};

/**
 * Resolves the next owner in the ladder:
 *   Level 2 (Supervisor): role='officer', officerLevel='supervisor' in the same department
 *                         (fallback to any active supervisor, then any admin if none exists).
 *   Level 3 (Senior Officer / Admin): role='admin'.
 */
const findOwnerForLevel = async ({ level, departmentId, excludeUserId }) => {
  if (level === 2) {
    const deptQuery = {
      role: 'officer',
      officerLevel: 'supervisor',
      isBlocked: { $ne: true },
      ...(departmentId ? { departmentId } : {}),
    };
    if (excludeUserId) deptQuery._id = { $ne: excludeUserId };
    let supervisor = await User.findOne(deptQuery).select('_id username email role officerLevel').lean();
    if (supervisor) return supervisor;

    // Fallback: any active supervisor
    const anySupQuery = { role: 'officer', officerLevel: 'supervisor', isBlocked: { $ne: true } };
    if (excludeUserId) anySupQuery._id = { $ne: excludeUserId };
    supervisor = await User.findOne(anySupQuery).select('_id username email role officerLevel').lean();
    if (supervisor) return supervisor;

    // Fallback: platform admin
    return User.findOne({ role: 'admin', isBlocked: { $ne: true } })
      .select('_id username email role officerLevel')
      .lean();
  }

  if (level === 3) {
    return User.findOne({ role: 'admin', isBlocked: { $ne: true } })
      .select('_id username email role officerLevel')
      .lean();
  }

  return null;
};

/**
 * Deterministic Extension 07 Escalation Engine.
 * Moves a single grievance up one level (or flags human intervention at Level 3 SLA miss),
 * preserves original createdAt, evidence, previous deadlines, and reasons,
 * and processes every triggerKey strictly once.
 */
export const escalateComplaint = async ({
  complaintId,
  trigger, // 'dispute' | 'sla_missed'
  reason = '',
  triggerKey,
  actorId = null,
  actorType = 'system',
  now = getNow(),
  nextSlaHours = null,
}) => {
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) {
    return { escalated: false, skipped: true, reason: 'complaint_not_found' };
  }

  const fromLevel = complaint.escalationLevel || 1;
  const previousDeadline = complaint.deadline || null;

  // Deterministic trigger key guarantees each trigger is processed strictly once.
  const effectiveTriggerKey =
    triggerKey ||
    (trigger === 'dispute'
      ? `dispute:${complaint.disputeCount || 1}`
      : `sla_missed:L${fromLevel}:${previousDeadline ? previousDeadline.getTime() : 'none'}`);

  // Fast idempotency check
  if (complaint.processedTriggers?.includes(effectiveTriggerKey)) {
    return {
      escalated: false,
      skipped: true,
      reason: 'already_processed',
      triggerKey: effectiveTriggerKey,
      complaint,
    };
  }

  // Determine target level & human intervention state
  const isAtSeniorLevel = fromLevel >= 3;
  const humanIntervention = isAtSeniorLevel && trigger === 'sla_missed';
  const toLevel = humanIntervention ? 3 : Math.min(fromLevel + 1, 3);
  const priorityBefore = complaint.priority || 'Medium';
  const priorityAfter = nextPriority(priorityBefore);

  // If senior officer (Admin) already has the case and deadline is missed -> flag for human intervention
  if (humanIntervention) {
    const flagUpdate = await Complaint.findOneAndUpdate(
      { _id: complaint._id, processedTriggers: { $ne: effectiveTriggerKey } },
      {
        $set: {
          requiresHumanIntervention: true,
          humanInterventionReason: reason || 'Senior Officer (Admin) missed the SLA deadline.',
          humanInterventionFlaggedAt: now,
          priority: priorityAfter,
        },
        $addToSet: { processedTriggers: effectiveTriggerKey },
      },
      { new: true }
    );

    if (!flagUpdate) {
      return { escalated: false, skipped: true, reason: 'already_processed', triggerKey: effectiveTriggerKey };
    }

    // Mark active deadline as missed (keep full history)
    const deadlineHistory = Array.isArray(flagUpdate.deadlineHistory) ? [...flagUpdate.deadlineHistory] : [];
    const activeEntry = deadlineHistory.find((d) => d.status === 'active');
    if (activeEntry) activeEntry.status = 'missed';

    const ageHours = Math.max(0, (now.getTime() - new Date(flagUpdate.createdAt).getTime()) / (60 * 60 * 1000));
    const { brief, mode } = await fetchHandoffBrief({
      ticketId: flagUpdate.ticketId,
      trigger,
      fromLevel,
      toLevel: 3,
      humanIntervention: true,
      priorityBefore,
      priorityAfter,
      reason: flagUpdate.humanInterventionReason,
      description: flagUpdate.description,
      originalCreatedAt: new Date(flagUpdate.createdAt).toISOString(),
      previousDeadline: previousDeadline ? previousDeadline.toISOString() : null,
      nextDeadline: null,
      ageHours,
      disputeCount: flagUpdate.disputeCount || 0,
      evidenceCount: flagUpdate.images?.length || 0,
      hasWorkImage: Boolean(flagUpdate.workImage),
      locality: flagUpdate.location?.address || '',
      category: flagUpdate.aiAssessment?.category || '',
      deadlineHistory,
    });

    flagUpdate.deadlineHistory = deadlineHistory;
    flagUpdate.escalationHistory.push({
      triggerKey: effectiveTriggerKey,
      trigger,
      fromLevel,
      toLevel: 3,
      fromOwnerId: flagUpdate.assignedOfficer || null,
      toOwnerId: flagUpdate.assignedOfficer || null,
      fromOwnerLabel: LEVEL_LABELS[fromLevel],
      toOwnerLabel: 'Human Intervention Review',
      priorityBefore,
      priorityAfter,
      previousDeadline,
      nextDeadline: null,
      reason: flagUpdate.humanInterventionReason,
      handoffBrief: brief,
      handoffMode: mode,
      humanIntervention: true,
      escalatedAt: now,
    });
    await flagUpdate.save();

    await logAudit({
      actorId,
      actorType,
      complaintId: flagUpdate._id,
      action: 'HUMAN_INTERVENTION_FLAGGED',
      previousStatus: complaint.status,
      newStatus: flagUpdate.status,
      description: `${flagUpdate.ticketId}: ${flagUpdate.humanInterventionReason} Priority: ${priorityBefore} -> ${priorityAfter}.`,
      source: 'escalation_engine',
      policyRule: 'EXT07_SENIOR_SLA_MISS_FLAG',
    });

    await notifyCentralReviewers({
      complaintId: flagUpdate._id,
      title: `[HUMAN INTERVENTION] ${flagUpdate.ticketId}`,
      message: `Senior Officer (Admin) missed SLA deadline. Flagged for immediate human intervention.\n${brief}`,
      type: 'system',
    });

    return {
      escalated: true,
      humanIntervention: true,
      triggerKey: effectiveTriggerKey,
      fromLevel,
      toLevel: 3,
      handoffBrief: brief,
      complaint: flagUpdate,
    };
  }

  // Normal escalation: Level 1 -> Level 2 (Supervisor) or Level 2 -> Level 3 (Senior Officer / Admin)
  const newOwner = await findOwnerForLevel({
    level: toLevel,
    departmentId: complaint.departmentId,
    excludeUserId: complaint.assignedOfficer,
  });

  const slaHours = Number(nextSlaHours) > 0 ? Number(nextSlaHours) : LEVEL_SLA_HOURS[toLevel] || 24;
  const nextDeadline = new Date(now.getTime() + slaHours * 60 * 60 * 1000);
  const newStatus = trigger === 'dispute' ? 'Reopened' : complaint.status;
  const fromOwnerId = complaint.assignedOfficer || null;
  const toOwnerId = newOwner ? newOwner._id : fromOwnerId;

  // Atomic idempotency claim prevents double escalation even under concurrent cron runs.
  const updated = await Complaint.findOneAndUpdate(
    { _id: complaint._id, processedTriggers: { $ne: effectiveTriggerKey } },
    {
      $set: {
        status: newStatus,
        escalationLevel: toLevel,
        escalationRoleLabel: LEVEL_LABELS[toLevel],
        assignedOfficer: toOwnerId,
        deadline: nextDeadline,
        priority: priorityAfter,
        slaAlertSentAt: now,
      },
      $addToSet: { processedTriggers: effectiveTriggerKey },
    },
    { new: true }
  );

  if (!updated) {
    return { escalated: false, skipped: true, reason: 'already_processed', triggerKey: effectiveTriggerKey };
  }

  // Preserve previous deadline history before recording the new active deadline
  const deadlineHistory = Array.isArray(updated.deadlineHistory) ? [...updated.deadlineHistory] : [];
  if (deadlineHistory.length > 0) {
    const prevActive = deadlineHistory[deadlineHistory.length - 1];
    if (prevActive.status === 'active') {
      prevActive.status = trigger === 'sla_missed' ? 'missed' : 'superseded';
    }
  } else if (previousDeadline) {
    deadlineHistory.push({
      level: fromLevel,
      ownerId: fromOwnerId,
      ownerLabel: LEVEL_LABELS[fromLevel],
      deadline: previousDeadline,
      reason: 'Initial SLA deadline',
      setAt: complaint.createdAt,
      status: trigger === 'sla_missed' ? 'missed' : 'superseded',
    });
  }

  deadlineHistory.push({
    level: toLevel,
    ownerId: toOwnerId,
    ownerLabel: LEVEL_LABELS[toLevel],
    deadline: nextDeadline,
    reason: reason || (trigger === 'dispute' ? 'Reopened due to citizen dispute' : 'Escalated due to missed SLA'),
    setAt: now,
    status: 'active',
  });

  const ageHours = Math.max(0, (now.getTime() - new Date(updated.createdAt).getTime()) / (60 * 60 * 1000));
  const { brief, mode } = await fetchHandoffBrief({
    ticketId: updated.ticketId,
    trigger,
    fromLevel,
    toLevel,
    humanIntervention: false,
    priorityBefore,
    priorityAfter,
    reason,
    description: updated.description,
    originalCreatedAt: new Date(updated.createdAt).toISOString(),
    previousDeadline: previousDeadline ? previousDeadline.toISOString() : null,
    nextDeadline: nextDeadline.toISOString(),
    ageHours,
    disputeCount: updated.disputeCount || 0,
    evidenceCount: updated.images?.length || 0,
    hasWorkImage: Boolean(updated.workImage),
    locality: updated.location?.address || '',
    category: updated.aiAssessment?.category || '',
    deadlineHistory,
  });

  updated.deadlineHistory = deadlineHistory;
  updated.escalationHistory.push({
    triggerKey: effectiveTriggerKey,
    trigger,
    fromLevel,
    toLevel,
    fromOwnerId,
    toOwnerId,
    fromOwnerLabel: LEVEL_LABELS[fromLevel],
    toOwnerLabel: LEVEL_LABELS[toLevel],
    priorityBefore,
    priorityAfter,
    previousDeadline,
    nextDeadline,
    reason: reason || (trigger === 'dispute' ? 'Citizen disputed resolution' : 'Missed SLA deadline'),
    handoffBrief: brief,
    handoffMode: mode,
    humanIntervention: false,
    escalatedAt: now,
  });
  await updated.save();

  await logAudit({
    actorId,
    actorType,
    complaintId: updated._id,
    action: trigger === 'dispute' ? 'REOPENED_AND_ESCALATED' : 'SLA_MISSED_ESCALATED',
    previousStatus: complaint.status,
    newStatus: updated.status,
    description: `${updated.ticketId} escalated L${fromLevel} (${LEVEL_LABELS[fromLevel]}) -> L${toLevel} (${LEVEL_LABELS[toLevel]}). Priority: ${priorityBefore} -> ${priorityAfter}. Next deadline: ${nextDeadline.toISOString()}. Reason: ${reason || trigger}.`,
    source: 'escalation_engine',
    policyRule: trigger === 'dispute' ? 'EXT07_DISPUTE_REOPEN' : 'EXT07_SLA_MISS_ESCALATION',
  });

  if (newOwner) {
    await notifyUser({
      userId: newOwner._id,
      complaintId: updated._id,
      title: `[ESCALATED L${toLevel}] ${updated.ticketId}`,
      message: `Case assigned to ${LEVEL_LABELS[toLevel]} (${trigger === 'dispute' ? 'Citizen Dispute' : 'Missed SLA'}). New deadline: ${nextDeadline.toISOString()}.\n${brief}`,
      type: trigger === 'dispute' ? 'dispute_update' : 'system',
    });
  }

  return {
    escalated: true,
    humanIntervention: false,
    triggerKey: effectiveTriggerKey,
    fromLevel,
    toLevel,
    newOwner: newOwner ? { _id: newOwner._id, username: newOwner.username, role: newOwner.role } : null,
    priorityBefore,
    priorityAfter,
    previousDeadline,
    nextDeadline,
    handoffBrief: brief,
    handoffMode: mode,
    complaint: updated,
  };
};

/**
 * Citizen dispute helper: reopens the same ticket ID and escalates one level.
 */
export const disputeAndReopen = async ({
  complaintId,
  citizenId,
  reason,
  now = getNow(),
  nextSlaHours = null,
}) => {
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) throw new Error('Complaint not found');

  complaint.disputeCount = (complaint.disputeCount || 0) + 1;
  complaint.disputeReason = reason || 'Citizen disputed the resolution.';
  await complaint.save();

  const triggerKey = `dispute:${complaint.disputeCount}`;
  return escalateComplaint({
    complaintId: complaint._id,
    trigger: 'dispute',
    reason: complaint.disputeReason,
    triggerKey,
    actorId: citizenId,
    actorType: 'citizen',
    now,
    nextSlaHours,
  });
};

/**
 * Scans open complaints against the simulated (or real) clock and escalates
 * any complaint whose active deadline has been missed — strictly once per deadline.
 */
export const runSlaDeadlineEscalation = async ({ now = getNow() } = {}) => {
  const overdue = await Complaint.find({
    status: { $in: OPEN_STATUSES },
    deadline: { $lte: now },
    requiresHumanIntervention: { $ne: true },
  })
    .select('_id ticketId escalationLevel deadline')
    .limit(200)
    .lean();

  const results = [];
  for (const c of overdue) {
    const level = c.escalationLevel || 1;
    const triggerKey = `sla_missed:L${level}:${new Date(c.deadline).getTime()}`;
    const outcome = await escalateComplaint({
      complaintId: c._id,
      trigger: 'sla_missed',
      reason: `${LEVEL_LABELS[level]} missed SLA deadline (${new Date(c.deadline).toISOString()})`,
      triggerKey,
      actorType: 'system',
      now,
    });
    results.push({ ticketId: c.ticketId, ...outcome });
  }

  return {
    checkedAt: now.toISOString(),
    overdueCount: overdue.length,
    escalatedCount: results.filter((r) => r.escalated).length,
    results,
  };
};

/**
 * Returns the complete Extension 07 timeline under one ticket ID.
 */
export const getComplaintTimeline = async (complaintId) => {
  const complaint = await Complaint.findById(complaintId)
    .select(
      'ticketId status priority createdAt deadline escalationLevel escalationRoleLabel disputeCount disputeReason requiresHumanIntervention humanInterventionReason humanInterventionFlaggedAt images workImage deadlineHistory escalationHistory assignedOfficer'
    )
    .populate('assignedOfficer', 'username email role officerLevel')
    .lean();

  if (!complaint) return null;

  return {
    ticketId: complaint.ticketId,
    status: complaint.status,
    priority: complaint.priority,
    originalCreatedAt: complaint.createdAt,
    currentOwner: complaint.assignedOfficer || null,
    escalationLevel: complaint.escalationLevel || 1,
    escalationRoleLabel: complaint.escalationRoleLabel || 'Duty Officer',
    currentDeadline: complaint.deadline || null,
    disputeCount: complaint.disputeCount || 0,
    disputeReason: complaint.disputeReason || null,
    requiresHumanIntervention: Boolean(complaint.requiresHumanIntervention),
    humanInterventionReason: complaint.humanInterventionReason || null,
    humanInterventionFlaggedAt: complaint.humanInterventionFlaggedAt || null,
    evidence: {
      citizenImages: complaint.images || [],
      workImage: complaint.workImage || null,
    },
    deadlineHistory: complaint.deadlineHistory || [],
    escalationHistory: complaint.escalationHistory || [],
  };
};

// =====================================================
// Existing proactive SLA risk-alert job (preserved)
// =====================================================

export const runProactiveEscalation = async () => {
  try {
    const sixHoursAgo = new Date(getNow().getTime() - 6 * 60 * 60 * 1000);
    const openComplaints = await Complaint.find({
      status: { $in: OPEN_STATUSES },
      $or: [{ slaAlertSentAt: { $exists: false } }, { slaAlertSentAt: { $lt: sixHoursAgo } }],
    })
      .select('ticketId status priority createdAt deadline departmentId assignedOfficer location aiAssessment')
      .limit(200)
      .lean();

    if (!openComplaints.length) return;

    const payload = {
      complaints: openComplaints.map((c) => ({
        complaint_id: String(c._id),
        ticketId: c.ticketId,
        status: c.status,
        createdAt: c.createdAt,
        deadline: c.deadline,
        category: c.aiAssessment?.category || '',
        agnoCategoryId: c.aiAssessment?.agnoCategoryId || '',
        responsible_department_id: c.aiAssessment?.responsibleDepartmentId || '',
        sla_days: c.aiAssessment?.slaDays || 5,
        locality: c.location?.address || '',
      })),
    };

    const res = await fetch(`${process.env.AI_SERVICE_URL}/proactive-alerts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-service-api-key': process.env.AI_SERVICE_API_KEY,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      logger.warn(`Proactive SLA check failed: HTTP ${res.status}`);
      return;
    }

    const data = await res.json();
    const byId = new Map(openComplaints.map((c) => [String(c._id), c]));

    for (const alert of data.alerts || []) {
      const c = byId.get(alert.complaint_id);
      if (!c) continue;

      await notifyDepartmentOfficers({
        departmentId: c.departmentId,
        assignedOfficer: c.assignedOfficer,
        complaintId: c._id,
        title: `[${alert.risk_level}] SLA Escalation: ${alert.ticketId}`,
        message: alert.reasons.join(' | '),
        type: 'system',
      });

      await Complaint.updateOne({ _id: c._id }, { $set: { slaAlertSentAt: getNow() } });
    }

    if (data.alert_count > 0) {
      logger.info(`Dispatched ${data.alert_count} proactive SLA escalation alerts`);
    }
  } catch (err) {
    logger.error(`runProactiveEscalation error: ${err.message}`);
  }
};
