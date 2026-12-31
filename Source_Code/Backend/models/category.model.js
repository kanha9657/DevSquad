import mongoose from 'mongoose';
import { PRIORITIES } from '../config/constants.js';

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    description: { type: String, trim: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    defaultPriority: { type: String, enum: PRIORITIES, default: 'Medium' },
    slaHours: { type: Number, min: 1, default: 72 },
    isSensitive: { type: Boolean, default: false },
    identityHiding: { type: Boolean, default: false },
    autoResolveAllowed: { type: Boolean, default: false },
    autoApproveAllowed: {
      type: Boolean,
      default: false,
    },
    requiresHumanReview: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

categorySchema.index({ departmentId: 1 });
categorySchema.index({ isActive: 1 });

export default mongoose.model('Category', categorySchema);
