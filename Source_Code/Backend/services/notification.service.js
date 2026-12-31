import crypto from 'node:crypto';
import Notification from '../models/notification.model.js';
import User from '../models/user.model.js';
import Complaint from '../models/complaint.model.js';
import { env } from '../config/env.js';
import { sendEmailDetailed, isEmailConfigured, maskEmail } from './email.service.js';
import { renderNotificationEmail } from '../utils/emailTemplates.js';
import logger from '../utils/logger.js';

let io = null;
export const setSocketServer = (server) => { io = server; };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** What goes to the browser: the notification without email-tracking internals. */
const publicView = (notification) => {
  const { emailStatus, emailSentAt, emailAttempts, emailDetail, dedupeKey, ...rest } = notification.toObject();
  return rest;
};

const setEmailState = (id, fields) => Notification.updateOne({ _id: id }, { $set: fields });

/**
 * Emails one saved notification to its recipient's registered address.
 * Never throws: every outcome is stored on the notification (emailStatus) and logged.
 */
export const deliverNotificationEmail = async (notification) => {
  const id = notification._id;
  const tag = `[email] notification=${id} type=${notification.type}`;

  try {
    // 1. Atomic claim: only one caller can move emailStatus from "none" to "sending".
    //    This makes duplicate sends impossible, even with retries or several server processes.
    const dedupeKey = crypto
      .createHash('sha1')
      .update([notification.userId, notification.complaintId || '', notification.type, notification.title, notification.message].join('|'))
      .digest('hex');

    const claim = await Notification.updateOne(
      { _id: id, emailStatus: null },
      { $set: { emailStatus: 'sending', dedupeKey } }
    );
    if (claim.modifiedCount !== 1) {
      logger.info(`${tag} already handled, skipping`);
      return;
    }

    const skip = async (reason) => {
      await setEmailState(id, { emailStatus: 'skipped', emailDetail: reason });
      logger.info(`${tag} skipped: ${reason}`);
    };

    // 2. Cheap configuration checks.
    if (!isEmailConfigured()) return skip('smtp_not_configured');
    if (env.email.disabledTypes.includes(notification.type)) return skip('type_disabled');

    // 3. Recipient comes from the User collection; never from the caller.
    const recipient = await User.findById(notification.userId)
      .select('username email role isBlocked isVerified')
      .lean();
    if (!recipient) return skip('user_not_found');
    if (recipient.isBlocked) return skip('user_blocked');
    if (!recipient.email || !EMAIL_PATTERN.test(recipient.email)) return skip('invalid_email');
    if (env.requireEmailVerification && !recipient.isVerified) return skip('email_not_verified');

    // 4. Same message to the same user inside the window: only the oldest one is emailed.
    if (env.email.dedupeWindowSeconds > 0) {
      const duplicate = await Notification.exists({
        _id: { $lt: id },
        dedupeKey,
        emailStatus: { $in: ['sending', 'sent'] },
        createdAt: { $gte: new Date(Date.now() - env.email.dedupeWindowSeconds * 1000) },
      });
      if (duplicate) return skip('duplicate_within_window');
    }

    // 5. Complaint context for the template.
    const complaint = notification.complaintId
      ? await Complaint.findById(notification.complaintId).select('ticketId status').lean()
      : null;

    const { subject, html, text } = renderNotificationEmail({ recipient, notification, complaint });

    // 6. Send with a small retry for temporary SMTP problems.
    const { maxAttempts, retryDelayMs } = env.email;
    let result;
    let attempts = 0;
    while (attempts < maxAttempts) {
      attempts += 1;
      result = await sendEmailDetailed({ to: recipient.email, subject, html, text });
      if (result.ok || result.permanent) break;
      logger.warn(`${tag} attempt ${attempts}/${maxAttempts} failed: ${result.error}`);
      if (attempts < maxAttempts) await sleep(retryDelayMs * attempts);
    }

    if (result.ok) {
      await setEmailState(id, { emailStatus: 'sent', emailSentAt: new Date(), emailAttempts: attempts });
      logger.info(`${tag} sent to ${maskEmail(recipient.email)} role=${recipient.role} attempts=${attempts}`);
    } else {
      await setEmailState(id, { emailStatus: 'failed', emailAttempts: attempts, emailDetail: String(result.error).slice(0, 300) });
      logger.error(`${tag} FAILED for ${maskEmail(recipient.email)} after ${attempts} attempt(s): ${result.error}`);
    }
  } catch (err) {
    logger.error(`${tag} unexpected error: ${err.message}`);
    await setEmailState(id, { emailStatus: 'failed', emailDetail: String(err.message).slice(0, 300) }).catch(() => {});
  }
};

/** Fire-and-forget: the caller (and the complaint workflow) never waits for SMTP. */
const queueNotificationEmail = (notification) => {
  setImmediate(() => {
    deliverNotificationEmail(notification).catch((err) =>
      logger.error(`[email] queue error for notification=${notification._id}: ${err.message}`)
    );
  });
};

/**
 * Creates an in-app notification, pushes it over Socket.IO to that user's private room,
 * and emails the same notification to the user's registered address (asynchronously).
 * Pass sendMail: false to keep a notification in-app only.
 */
export const notifyUser = async ({ userId, complaintId, title, message, type = 'system', sendMail = true }) => {
  try {
    const n = await Notification.create({ userId, complaintId, title, message, type });
    if (io) io.to(`user:${userId}`).emit('notification', publicView(n));
    if (sendMail) queueNotificationEmail(n);
    return n;
  } catch (err) {
    logger.error(`notifyUser failed: ${err.message}`);
    return null;
  }
};

export const notifyDepartmentOfficers = async ({ departmentId, assignedOfficer, ...payload }) => {
  try {
    const ids = new Set();
    if (assignedOfficer) ids.add(String(assignedOfficer));
    const officers = await User.find({ role: 'officer', departmentId, isBlocked: false }).select('_id').limit(100).lean();
    officers.forEach((o) => ids.add(String(o._id)));
    await Promise.all([...ids].map((userId) => notifyUser({ userId, ...payload })));
  } catch (err) {
    logger.error(`notifyDepartmentOfficers failed: ${err.message}`);
  }
};
/**
 * Notifies central administrators when a complaint
 * cannot be mapped to a department.
 */
export const notifyCentralReviewers = async (payload) => {
  try {
    const admins = await User.find({
      role: 'admin',
      isBlocked: false,
    })
      .select('_id')
      .limit(100)
      .lean();

    if (!admins.length) {
      logger.error(
        `No central admin available for complaint ${payload.complaintId}`
      );
      return;
    }

    await Promise.all(
      admins.map((admin) =>
        notifyUser({
          userId: admin._id,
          ...payload,
        })
      )
    );
  } catch (err) {
    logger.error(
      `notifyCentralReviewers failed: ${err.message}`
    );
  }
};