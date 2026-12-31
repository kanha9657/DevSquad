import Complaint from '../models/complaint.model.js';
import User from '../models/user.model.js';
import { logAudit } from './audit.service.js';
import { notifyUser, notifyDepartmentOfficers, notifyCentralReviewers } from './notification.service.js';
import logger from '../utils/logger.js';

const settings = () => ({
  gapMs: (Number(process.env.REMINDER_AFTER_HOURS) || 24) * 3600 * 1000,
  maxReminders: Number(process.env.REMINDER_MAX) || 2,
  checkMs: (Number(process.env.FOLLOWUP_CHECK_SECONDS) || 300) * 1000,
});

/**
 * Reminds citizens who have not answered "is the repair done?" and flags cases for a human.
 * It never changes the status: silence is not agreement.
 */
export const runFollowUps = async (now = new Date()) => {
  const { gapMs, maxReminders } = settings();
  const waiting = await Complaint.find({
    status: 'Completed',
    citizenConfirmation: null,
    'followUp.flaggedAt': null,
    completedAt: { $lte: new Date(now - gapMs) },
  }).sort('completedAt').limit(200).lean();

  // Cases flagged after an earlier completion of the same complaint start again.
  const redone = await Complaint.find({
    status: 'Completed',
    citizenConfirmation: null,
    'followUp.flaggedAt': { $ne: null },
    $expr: { $ne: ['$followUp.cycle', '$completedAt'] },
    completedAt: { $lte: new Date(now - gapMs) },
  }).limit(50).lean();

  for (const c of [...waiting, ...redone]) {
    const sameCycle = c.followUp?.cycle && +c.followUp.cycle === +c.completedAt;
    const reminders = sameCycle ? c.followUp.reminders || 0 : 0;
    const last = sameCycle ? c.followUp.lastReminderAt : null;
    if (last && now - last < gapMs) continue;

    const urgent = ['High', 'Critical'].includes(c.priority) || Boolean(c.aiAssessment?.isSensitive);
    const flag = reminders >= (urgent ? 1 : maxReminders);
    const followUp = flag
      ? { cycle: c.completedAt, reminders, lastReminderAt: last, flaggedAt: now }
      : { cycle: c.completedAt, reminders: reminders + 1, lastReminderAt: now };

    // Claim the step first, so two servers cannot send the same reminder.
    const claim = await Complaint.updateOne(
      {
        _id: c._id,
        status: 'Completed',
        citizenConfirmation: null,
        'followUp.lastReminderAt': c.followUp?.lastReminderAt ?? null,
        'followUp.flaggedAt': c.followUp?.flaggedAt ?? null,
      },
      { $set: { followUp } }
    );
    if (claim.modifiedCount !== 1) continue;

    if (flag) {
      const payload = {
        complaintId: c._id,
        type: 'status_update',
        title: 'Citizen has not replied',
        message: `${c.ticketId}: no reply after ${reminders} reminder(s). Please follow up. This is not a confirmation.`,
      };
      // With no officer in the department, tell the administrators instead.
      const hasOfficer = c.departmentId
        && await User.exists({ role: 'officer', departmentId: c.departmentId, isBlocked: false });
      if (hasOfficer) {
        await notifyDepartmentOfficers({ departmentId: c.departmentId, assignedOfficer: c.assignedOfficer, ...payload });
      } else {
        await notifyCentralReviewers(payload);
      }
    } else {
      await notifyUser({
        userId: c.citizenId,
        complaintId: c._id,
        type: 'status_update',
        title: `Reminder ${followUp.reminders}: is the problem fixed?`,
        message: `Please open ${c.ticketId} and tell us whether the work is done. We will not assume it is fixed.`,
      });
    }

    await logAudit({
      actorType: 'system',
      complaintId: c._id,
      action: flag ? 'CITIZEN_NO_REPLY_FLAGGED' : 'CITIZEN_REMINDER_SENT',
      description: flag ? 'No citizen reply; flagged for human attention' : `Reminder ${followUp.reminders} sent`,
    });
  }
};

export const startFollowUps = () => {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runFollowUps();
    } catch (error) {
      logger.error(`Follow-up check failed: ${error.message}`);
    } finally {
      running = false;
    }
  }, settings().checkMs).unref();
};
