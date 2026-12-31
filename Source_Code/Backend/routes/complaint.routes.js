import { Router } from 'express';
import { body, query, param } from 'express-validator';

import * as c from '../controllers/complaint.controller.js';

import { protect } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate, mongoIdParam } from '../middleware/validate.middleware.js';
import { uploadMultiple, uploadAudio } from '../middleware/upload.middleware.js';
import { complaintLimiter } from '../middleware/rateLimit.middleware.js';
import { COMPLAINT_STATUSES } from '../config/constants.js';

const router = Router();

// ------------------------------------
// OFFICER / ADMIN / MIXED ROUTES
// (Must stay above citizen-only middleware)
// ------------------------------------

// Hotspot - citizen and admin
router.get(
  '/:complaintId/hotspot',
  protect,
  authorize('citizen', 'admin'),
  mongoIdParam('complaintId'),
  validate,
  c.getComplaintHotspot
);

// Re-evaluate complaint - officer and admin
router.post(
  '/:id/reevaluate',
  protect,
  authorize('officer', 'admin'),
  mongoIdParam(),
  validate,
  c.reevaluateComplaint
);

// ------------------------------------
// ALL REMAINING ROUTES REQUIRE CITIZEN
// AUTHENTICATION AND AUTHORIZATION
// ------------------------------------
router.use(protect, authorize('citizen'));

// ------------------------------------
// GET COMPLAINT CATEGORIES
// ------------------------------------
router.get('/categories', c.listCategories);

// ------------------------------------
// TRANSCRIBE AUDIO (WHISPER PROXY)
// Accepts recorded audio or uploaded audio file, max 5 MB
// ------------------------------------
router.post(
  '/transcribe',
  complaintLimiter,
  ...uploadAudio('file'),
  c.transcribeComplaintAudio
);

// ------------------------------------
// VALIDATE COMPLAINT
// ------------------------------------
router.post(
  '/validate',
  complaintLimiter,
  body('description')
    .exists()
    .withMessage('Complaint description is required')
    .bail()
    .isString()
    .withMessage('Description must be text')
    .bail()
    .trim()
    .isLength({ min: 10, max: 2000 })
    .withMessage('Description must be 10-2000 characters'),
  validate,
  c.validateComplaint
);

// ------------------------------------
// DRAFT COMPLAINT
// ------------------------------------
router.post(
  '/draft',
  body('description')
    .exists()
    .withMessage('Complaint description is required')
    .bail()
    .isString()
    .withMessage('Description must be text')
    .bail()
    .trim()
    .isLength({ min: 10, max: 2000 })
    .withMessage('Description must be 10-2000 characters'),

  body('latitude')
    .optional({ values: 'falsy' })
    .isFloat({ min: -90, max: 90 })
    .withMessage('Invalid latitude'),

  body('longitude')
    .optional({ values: 'falsy' })
    .isFloat({ min: -180, max: 180 })
    .withMessage('Invalid longitude'),

  validate,
  c.draftComplaint
);

// ------------------------------------
// CREATE COMPLAINT
// ------------------------------------
router.post(
  '/',
  complaintLimiter,
  uploadMultiple('images', 3),

  body('description')
    .exists()
    .withMessage('Complaint description is required')
    .bail()
    .isString()
    .withMessage('Description must be text')
    .bail()
    .trim()
    .isLength({ min: 10, max: 2000 })
    .withMessage('Description must be 10-2000 characters'),

  body('latitude')
    .optional({ values: 'falsy' })
    .isFloat({ min: -90, max: 90 })
    .withMessage('Invalid latitude'),

  body('longitude')
    .optional({ values: 'falsy' })
    .isFloat({ min: -180, max: 180 })
    .withMessage('Invalid longitude'),

  body('mobileNumber')
    .optional({ values: 'falsy' })
    .matches(/^(\+91)?[6-9]\d{9}$/)
    .withMessage('Invalid Indian mobile number'),

  validate,
  c.createComplaint
);

// ------------------------------------
// GET MY COMPLAINTS
// ------------------------------------
router.get(
  '/my',

  query('status')
    .optional()
    .isIn(COMPLAINT_STATUSES)
    .withMessage('Invalid complaint status'),

  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive number'),

  query('limit')
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage('Limit must be between 1 and 50'),

  validate,
  c.getMyComplaints
);

// ------------------------------------
// TRACK COMPLAINT
// ------------------------------------
router.get(
  '/track/:ticketId',
  param('ticketId')
    .matches(/^SGS-\d{4}-\d{4,}$/)
    .withMessage('Invalid ticket ID'),

  validate,
  c.trackComplaint
);

// ------------------------------------
// COMPLAINT HISTORY
// ------------------------------------
router.get(
  '/:id/history',
  mongoIdParam(),
  validate,
  c.getHistory
);

// ------------------------------------
// ESCALATION & SLA TIMELINE
// ------------------------------------
router.get(
  '/:id/timeline',
  mongoIdParam(),
  validate,
  c.getTimeline
);

// ------------------------------------
// DISPUTE COMPLAINT
// ------------------------------------
router.post(
  '/:id/dispute',
  mongoIdParam(),

  body('reason')
    .trim()
    .isLength({ min: 10, max: 1000 })
    .withMessage('Reason must be 10-1000 characters'),

  validate,
  c.disputeComplaint
);

// ------------------------------------
// CONFIRM REPAIR
// ------------------------------------
router.post(
  '/:id/confirm-repair',
  mongoIdParam(),

  body('answer')
    .isIn(['yes', 'no', 'not_sure'])
    .withMessage('Answer must be yes, no or not_sure'),

  body('comment')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 500 }),

  validate,
  c.confirmRepair
);

// ------------------------------------
// RATE RESOLVED COMPLAINT
// ------------------------------------
router.post(
  '/:id/rating',
  mongoIdParam(),

  body('rating')
    .isInt({ min: 1, max: 5 })
    .withMessage('Rating must be between 1 and 5'),

  body('feedback')
    .optional()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Feedback cannot exceed 1000 characters'),

  validate,
  c.rateComplaint
);

// ------------------------------------
// GET COMPLAINT DETAILS
// Keep this after specific routes.
// ------------------------------------
router.get(
  '/:id',
  mongoIdParam(),
  validate,
  c.getComplaint
);

export default router;