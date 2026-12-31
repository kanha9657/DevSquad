import mongoose from 'mongoose';
import { COMPLAINT_STATUSES, PRIORITIES, SLA_RISKS } from '../config/constants.js';

const { ObjectId } = mongoose.Schema.Types;

const complaintSchema = new mongoose.Schema(
  {
    officerDecision: {
      decision: {
        type: String,
        enum: ['APPROVED', 'REJECTED'],
      },
      officerId: {
        type: ObjectId,
        ref: 'User',
      },
      reason: {
        type: String,
        trim: true,
        maxlength: 1000,
      },
      decidedAt: Date,
    },

    autoApprovedAt: Date,
    ticketId: {
      type: String,
      required: true,
      unique: true,
    },

    citizenId: {
      type: ObjectId,
      ref: 'User',
      required: true,
    },

    categoryId: {
      type: ObjectId,
      ref: 'Category',
      default: null,
    },

    departmentId: {
      type: ObjectId,
      ref: 'Department',
      default: null,
    },

    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 2000,
    },

    images: {
      type: [String],
      default: [],
    },

    location: {
      latitude: {
        type: Number,
        min: -90,
        max: 90,
      },

      longitude: {
        type: Number,
        min: -180,
        max: 180,
      },

      geo: {
        type: {
          type: String,
          enum: ['Point'],
        },
        coordinates: {
          type: [Number], // [longitude, latitude]
        },
      },

      address: {
        type: String,
        trim: true,
      },
    },

    mobileNumber: {
      type: String,
    },

    assignedOfficer: {
      type: ObjectId,
      ref: 'User',
    },

    assignedWorker: {
      type: ObjectId,
      ref: 'User',
    },

    priority: {
      type: String,
      enum: PRIORITIES,
      default: 'Medium',
    },

    status: {
      type: String,
      enum: COMPLAINT_STATUSES,
      default: 'Submitted',
    },

    workImage: String,

    // Sent by the browser so that a retried submission creates only one grievance.
    clientRequestId: { type: String, select: false },

    // Reminders sent while waiting for the citizen. Silence is never treated as agreement.
    followUp: {
      cycle: Date,
      reminders: Number,
      lastReminderAt: Date,
      flaggedAt: Date,
    },

    // The citizen's own answer about a reported repair. Supporting evidence, not proof.
    citizenConfirmation: {
      type: new mongoose.Schema(
        {
          answer: { type: String, enum: ['yes', 'no', 'not_sure'] },
          comment: { type: String, maxlength: 500 },
          answeredAt: Date,
        },
        { _id: false }
      ),
      default: null,
    },

    // Officer-only evidence check (hidden unless explicitly selected).
    repairVerification: { type: mongoose.Schema.Types.Mixed, select: false },

    rating: {
      type: Number,
      min: 1,
      max: 5,
    },

    rated: {
      type: Boolean,
      default: false,
    },

    feedback: {
      type: String,
      maxlength: 1000,
    },

    amount: {
      type: Number,
      min: 0,
      default: 0,
    },

    salaryPaid: {
      type: Boolean,
      default: false,
    },

    approvedAt: Date,
    deadline: Date,
    slaAlertSentAt: Date,
    completedAt: Date,

    // --- Extension 01: Live Policy & Schema Changes ---
    policyVersion: {
      type: String,
      default: 'v1',
    },
    followUpQuestion: {
      type: String,
      default: '',
    },
    policyHistory: [
      {
        _id: false,
        version: String,
        previousVersion: String,
        departmentRecommendation: String,
        deadline: Date,
        followUpQuestion: String,
        appliedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    // -------------------------------------------------

    rejectReason: String,
    disputeReason: String,

    disputeCount: {
      type: Number,
      default: 0,
    },

    // Extension 07: Escalation ladder & idempotent trigger tracking.
    // Level 1: Duty Officer | Level 2: Supervisor | Level 3: Senior Officer (Admin)
    escalationLevel: {
      type: Number,
      enum: [1, 2, 3],
      default: 1,
    },
    escalationRoleLabel: {
      type: String,
      default: 'Duty Officer',
    },
    requiresHumanIntervention: {
      type: Boolean,
      default: false,
    },
    humanInterventionReason: {
      type: String,
      default: null,
    },
    humanInterventionFlaggedAt: {
      type: Date,
      default: null,
    },
    deadlineHistory: {
      type: [
        {
          _id: false,
          level: Number,
          ownerId: { type: ObjectId, ref: 'User' },
          ownerLabel: String,
          deadline: Date,
          reason: String,
          setAt: Date,
          status: {
            type: String,
            enum: ['active', 'missed', 'superseded', 'met'],
            default: 'active',
          },
        },
      ],
      default: [],
    },
    escalationHistory: {
      type: [
        {
          _id: false,
          triggerKey: String,
          trigger: { type: String, enum: ['dispute', 'sla_missed'] },
          fromLevel: Number,
          toLevel: Number,
          fromOwnerId: { type: ObjectId, ref: 'User' },
          toOwnerId: { type: ObjectId, ref: 'User' },
          fromOwnerLabel: String,
          toOwnerLabel: String,
          priorityBefore: String,
          priorityAfter: String,
          previousDeadline: Date,
          nextDeadline: Date,
          reason: String,
          handoffBrief: String,
          handoffMode: { type: String, enum: ['llm', 'template'], default: 'template' },
          humanIntervention: { type: Boolean, default: false },
          escalatedAt: Date,
        },
      ],
      default: [],
    },
    // Guarantees each escalation trigger (dispute or SLA miss) is processed strictly once.
    processedTriggers: {
      type: [String],
      default: [],
    },

    aiAssessment: {
      status: {
        type: String,
        enum: ['completed', 'failed', 'needs_review'],
      },

      category: String,

      confidence: {
        type: Number,
        min: 0,
        max: 1,
        default: null,
      },

      priority: {
        type: String,
        enum: PRIORITIES,
      },

      departmentRecommendation: String,

      isSensitive: {
        type: Boolean,
        default: false,
      },

      identityHiding: {
        type: Boolean,
        default: false,
      },

      requiresHumanReview: {
        type: Boolean,
        default: true,
      },

      autoResolutionAllowed: {
        type: Boolean,
        default: false,
      },

      duplicateProbability: {
        type: Number,
        min: 0,
        max: 1,
        default: null,
      },

      categoryId: { type: ObjectId, ref: 'Category' },
      agnoCategoryId: String,
      subcategory: String,
      responsibleDepartmentId: String,
      defaultAssignee: String,
      slaDays: Number,
      policyNote: String,
      reason: String,

      originalDescription: String,
      translatedDescription: String,
      detectedLanguage: {
        type: String,
        default: 'en',
      },
      wasTranslated: {
        type: Boolean,
        default: false,
      },

      pipelineStatus: { type: String, enum: ['complete', 'partial', 'failed'] },
      pipelineErrors: [String],
      reviewReasons: [String],
      missingInformation: [String],
      suggestedUrgency: String,
      triageRationale: String,

      duplicateStatus: String,
      possibleDuplicate: Boolean,
      duplicateRationale: String,
      duplicateCandidates: [
        {
          _id: false,
          complaintId: { type: ObjectId, ref: 'Complaint' },
          similarity: Number,
          flagged: Boolean,
        },
      ],

      sop: {
        status: String,
        policyIds: [String],
        evidenceSummary: String,
        suggestedNextSteps: [String],
        gaps: [String],
      },

      summary: String,
      evidence: [String],

      historyStatus: String,
      similarCases: [
        {
          _id: false,
          caseId: String,
          similarity: Number,
          complaint: String,
          category: String,
          subcategory: String,
          locality: String,
          status: String,
          resolution: String,
          resolvedBy: String,
          feedback: String,
          submittedOn: String,
          resolvedOn: String,
        },
      ],

      slaEstimate: {
        estimatedHours: Number,

        risk: {
          type: String,
          enum: SLA_RISKS,
        },

        basis: String,
        riskBasis: String,
        resolvedSamples: Number,
        openWorkload: Number,
        deadlineStatus: String,
        rationale: String,
        recommendedEscalation: String,
        configuredSlaDays: Number,
      },
      recommendation: {
        type: String,
        enum: ['APPROVE', 'REJECT', 'REVIEW'],
        default: 'REVIEW',
      },

      recommendationReason: {
        type: String,
        default: null,
      },

      recommendedAt: Date,

      autoApproval: {
        eligible: {
          type: Boolean,
          default: false,
        },
        reasons: {
          type: [String],
          default: [],
        },
        checkedAt: Date,
        executed: {
          type: Boolean,
          default: false,
        },
      },
      model: String,
      processedAt: Date,
    },

    clustering: {
      semanticScore: { type: Number, min: 0, max: 1 },
      geoScore: { type: Number, min: 0, max: 1 },
      timeScore: { type: Number, min: 0, max: 1 },
      compositeScore: { type: Number, min: 0, max: 1 },
      linkedAt: Date,
    },

    incidentId: {
      type: ObjectId,
      ref: 'Incident',
    },
  },
  {
    timestamps: true,
  }
);

// Automatically sync GeoJSON Point from latitude/longitude before saving
complaintSchema.pre('save', function (next) {
  const lat = this.location?.latitude;
  const lng = this.location?.longitude;

  if (typeof lat === 'number' && typeof lng === 'number') {
    this.location.geo = {
      type: 'Point',
      coordinates: [lng, lat], // MongoDB GeoJSON requires [longitude, latitude]
    };
  }
  next();
});

complaintSchema.index({ citizenId: 1, createdAt: -1 });
complaintSchema.index(
  { citizenId: 1, clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } }
);
complaintSchema.index({ departmentId: 1, status: 1 });
complaintSchema.index({ categoryId: 1, createdAt: -1 });
complaintSchema.index({ assignedOfficer: 1 });
complaintSchema.index({ assignedWorker: 1 });
complaintSchema.index({ incidentId: 1 });
complaintSchema.index({ 'location.geo': '2dsphere' });
complaintSchema.index({ policyVersion: 1 }); // Added for quick policy filtering
complaintSchema.index({
  'aiAssessment.recommendation': 1,
});

complaintSchema.index({
  'officerDecision.decision': 1,
});

complaintSchema.index({
  autoApprovedAt: -1,
});

export default mongoose.model('Complaint', complaintSchema);