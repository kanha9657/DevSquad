
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLE_VALUES, ROLES, WORKER_STATUSES } from '../config/constants.js';

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    password: {
      type: String,
      required: true,
      select: false
    },

    mobileNumber: { type: String, trim: true },

    role: {
      type: String,
      enum: ROLE_VALUES,
      default: ROLES.CITIZEN,
      index: true
    },

    profilePhoto: String,

    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      index: true
    },

    // Escalation rank for users with role='officer'.
    // Level 1: 'duty' | Level 2: 'supervisor' | Level 3: role='admin' (Senior Officer)
    officerLevel: {
      type: String,
      enum: ['duty', 'supervisor'],
      default: 'duty'
    },

    isVerified: { type: Boolean, default: false },
    otpHash: { type: String, select: false },
    otpExpiry: { type: Date, select: false },
    otpPurpose: {
      type: String,
      enum: ['verify', 'reset'],
      select: false
    },
    otpAttempts: { type: Number, default: 0, select: false },
    passwordChangedAt: Date,

    isOnline: { type: Boolean, default: false },
    lastSeen: Date,

    workerStatus: {
      type: String,
      enum: WORKER_STATUSES
    },

    leaveFrom: Date,
    leaveTo: Date,
    leaveReason: String,

    balance: { type: Number, default: 0, min: 0 },
    rewardPoints: { type: Number, default: 0, min: 0 },

    isBlocked: { type: Boolean, default: false }
  },
  { timestamps: true }
);

// Hash password before saving
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;

  this.password = await bcrypt.hash(this.password, 12);
});

// Compare password during login
userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

// Hide sensitive fields in JSON responses
userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.otpHash;
    delete ret.otpExpiry;
    delete ret.otpPurpose;
    delete ret.otpAttempts;
    delete ret.__v;

    return ret;
  }
});

export default mongoose.model('User', userSchema);
