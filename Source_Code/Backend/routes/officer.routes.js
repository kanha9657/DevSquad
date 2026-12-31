import { Router } from 'express';
import { body, query } from 'express-validator';
import * as c from '../controllers/officer.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate, mongoIdParam } from '../middleware/validate.middleware.js';
import { COMPLAINT_STATUSES, PRIORITIES } from '../config/constants.js';

const router = Router();
router.use(protect, authorize('officer', 'admin'));

router.get('/report', c.getOfficerReport);

const optional = [
  body('priority').optional().isIn(PRIORITIES),
  body('amount').optional().isFloat({ min: 0, max: 1000000 }),
  body('deadline')
    .optional()
    .isISO8601()
    .custom((v) => new Date(v) > new Date())
    .withMessage('Deadline must be in the future'),
];

router.get(
  '/complaints',
  query('status').optional().isIn(COMPLAINT_STATUSES),
  query('priority').optional().isIn(PRIORITIES),
  query('flagged').optional().isBoolean(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 50 }),
  validate,
  c.listComplaints
);

router.get('/complaints/:id', mongoIdParam(), validate, c.getComplaint);
router.patch('/complaints/:id/assign', mongoIdParam(), body('workerId').isMongoId(), ...optional, validate, c.assign);
router.patch('/complaints/:id/status', mongoIdParam(), body('status').isIn(COMPLAINT_STATUSES), body('note').optional().trim().isLength({ max: 500 }), validate, c.updateStatus);
router.post('/complaints/:id/approve', mongoIdParam(), body('note').optional().trim().isLength({ max: 500 }), ...optional, validate, c.approve);
router.post('/complaints/:id/reject', mongoIdParam(), body('reason').trim().isLength({ min: 5, max: 500 }).withMessage('Rejection reason is required (5-500 chars)'), validate, c.reject);

router.get('/workers', query('departmentId').optional().isMongoId(), validate, c.listWorkers);
router.get('/analytics', c.analytics);

router.get(
  '/hotspots',
  query('status').optional().isIn(COMPLAINT_STATUSES),
  query('days').optional().isInt({ min: 1, max: 365 }),
  query('minCount').optional().isInt({ min: 1, max: 100 }),
  query('precision').optional().isInt({ min: 1, max: 4 }),
  validate,
  c.getHotspots
);

router.get('/incidents', c.listIncidents);
router.get('/incidents/:id', mongoIdParam(), validate, c.getIncident);
router.patch(
  '/incidents/:id/status',
  mongoIdParam(),
  body('status').isIn(['Open', 'Resolved']),
  body('note').optional().trim().isLength({ max: 500 }),
  validate,
  c.updateIncidentStatus
);

export default router;
