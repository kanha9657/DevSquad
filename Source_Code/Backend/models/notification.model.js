import mongoose from 'mongoose';
import { NOTIFICATION_TYPES } from '../config/constants.js';

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    complaintId: { type: mongoose.Schema.Types.ObjectId, ref: 'Complaint' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, default: 'system' },
    isRead: { type: Boolean, default: false },

    // Email delivery tracking. Hidden from API responses (select: false).
    // Missing emailStatus = no email attempt yet; the atomic null -> 'sending' claim prevents duplicate sends.
    emailStatus: { type: String, enum: ['sending', 'sent', 'failed', 'skipped'], select: false },
    emailSentAt: { type: Date, select: false },
    emailAttempts: { type: Number, select: false },
    emailDetail: { type: String, select: false },
    dedupeKey: { type: String, select: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, isRead: 1 });
notificationSchema.index({ dedupeKey: 1, createdAt: -1 }, { sparse: true });

export default mongoose.model('Notification', notificationSchema);
