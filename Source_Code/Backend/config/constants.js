export const ROLES = Object.freeze({ CITIZEN: 'citizen', OFFICER: 'officer', ADMIN: 'admin', WORKER: 'worker' });
export const ROLE_VALUES = Object.values(ROLES);

export const WORKER_STATUSES = ['available', 'busy', 'emergency_leave', 'offline'];

export const COMPLAINT_STATUSES = [
  'Submitted', 'AI_Processing', 'Pending_Review', 'Approved', 'Assigned',
  'In_Progress', 'Completed', 'Resolved', 'Rejected', 'Disputed', 'Reopened',
];
export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
export const SLA_RISKS = ['Low', 'Medium', 'High'];
export const ACTIVE_WORK_STATUSES = ['Assigned', 'In_Progress'];

export const NOTIFICATION_TYPES = [
  'complaint_submitted', 'complaint_assigned', 'status_update', 'complaint_completed',
  'complaint_rejected', 'dispute_update', 'worker_assignment', 'new_complaint', 'system',
];
export const AUDIT_ACTOR_TYPES = ['citizen', 'officer', 'admin', 'worker', 'ai', 'system'];

// Tunable business rules
export const AI_MIN_CONFIDENCE = 0.6;
export const DUPLICATE_GROUP_THRESHOLD = 0.8;
export const MAX_DISPUTES = 2;
export const REWARD_POINTS_PER_RATING = 10;
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const COUPON_DISCOUNT_OPTIONS = [5, 10, 15, 20];
export const COUPON_POINTS_PER_PERCENT = 10;
export const COUPON_VALID_DAYS = 30;
