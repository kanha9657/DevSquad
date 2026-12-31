import mongoose from 'mongoose';
import { AUDIT_ACTOR_TYPES } from '../config/constants.js';

const { ObjectId } = mongoose.Schema.Types;

const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: ObjectId, ref: 'User' },
    actorType: { type: String, enum: AUDIT_ACTOR_TYPES, required: true },
    complaintId: { type: ObjectId, ref: 'Complaint' },
    // For non-complaint records such as financial events (Withdrawal, Coupon, ...)
    entityType: String,
    entityId: ObjectId,
    action: { type: String, required: true },
    previousStatus: String,
    newStatus: String,
    description: String,
    source: { type: String, default: 'api' },
    aiModel: String,
    confidence: Number,
    evidence: [String],
    policyRule: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditLogSchema.index({ complaintId: 1, createdAt: 1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });

// Append-only: block every update/delete path exposed by the application layer.
const blocked = [
  'updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndReplace', 'replaceOne',
  'deleteOne', 'deleteMany', 'findOneAndDelete',
];
blocked.forEach((op) => {
  auditLogSchema.pre(op, function () {
    throw new Error('AuditLog is append-only');
  });
});

auditLogSchema.pre('save', function () {
  if (!this.isNew) {
    throw new Error('AuditLog is append-only');
  }
});

export default mongoose.model('AuditLog', auditLogSchema);
