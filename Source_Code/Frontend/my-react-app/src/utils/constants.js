// Values below mirror the backend's config/constants.js. If you change them there, change them here.
export const ROLE_HOME = {
  citizen: '/citizen/dashboard',
  officer: '/officer/dashboard',
  worker: '/worker/dashboard',
  admin: '/admin/dashboard',
}

export const STATUSES = [
  'Submitted', 'AI_Processing', 'Pending_Review', 'Approved', 'Assigned',
  'In_Progress', 'Completed', 'Resolved', 'Rejected', 'Disputed', 'Reopened',
]
export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical']
export const LANGUAGES = ['English', 'Hindi', 'Marathi']

export const AI_MIN_CONFIDENCE = 0.6 // below this the backend forces human review
export const COUPON_OPTIONS = [5, 10, 15, 20]
export const COUPON_POINTS_PER_PERCENT = 10
export const REWARD_POINTS_PER_RATING = 10
export const DUPLICATE_THRESHOLD = 0.8 // similarity at which the backend groups complaints into an incident
export const MAX_DISPUTES = 2

export const MAX_IMAGES = 3
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export const TICKET_PATTERN = /^SGS-\d{4}-\d{4,}$/
