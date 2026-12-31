import { Router } from 'express';
import { body, query } from 'express-validator';
import * as c from '../controllers/admin.controller.js';
import * as esc from '../controllers/escalation.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate, mongoIdParam } from '../middleware/validate.middleware.js';
import { COMPLAINT_STATUSES, PRIORITIES, ROLE_VALUES } from '../config/constants.js';

const router = Router();
router.use(protect, authorize('admin'));

const page = [query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 })];

// users
router.get('/users', query('role').optional().isIn(ROLE_VALUES), query('departmentId').optional().isMongoId(), ...page, validate, c.listUsers);
router.post('/users',
  body('username').trim().isLength({ min: 2, max: 60 }), body('email').isEmail().normalizeEmail({ gmail_remove_dots: false }),
  body('password').isLength({ min: 8, max: 72 }).matches(/[A-Za-z]/).matches(/\d/),
  body('role').isIn(ROLE_VALUES), body('departmentId').optional().isMongoId(),
  body('mobileNumber').optional({ values: 'falsy' }).matches(/^(\+91)?[6-9]\d{9}$/), validate, c.createUser);
router.patch('/users/:id', mongoIdParam(), body('role').optional().isIn(ROLE_VALUES), body('departmentId').optional({ values: 'null' }).isMongoId(), body('isBlocked').optional().isBoolean().toBoolean(), validate, c.updateUser);

// complaints
router.get('/complaints', query('status').optional().isIn(COMPLAINT_STATUSES), query('priority').optional().isIn(PRIORITIES),
  query('departmentId').optional().isMongoId(), query('categoryId').optional().isMongoId(), ...page, validate, c.listComplaints);

// categories
const categoryRules = (isCreate) => {
  const opt = (chain) => (isCreate ? chain : chain.optional());
  return [
    opt(body('name').trim().isLength({ min: 2, max: 100 })),
    opt(body('departmentId').isMongoId()),
    body('description').optional().trim().isLength({ max: 500 }),
    body('defaultPriority').optional().isIn(PRIORITIES),
    body('slaHours').optional().isInt({ min: 1, max: 24 * 365 }),
    body(['isSensitive', 'identityHiding', 'autoResolveAllowed', 'requiresHumanReview', 'isActive']).optional().isBoolean().toBoolean(),
  ];
};
router.post('/categories', ...categoryRules(true), validate, c.createCategory);
router.get('/categories', c.listCategories);
router.put('/categories/:id', mongoIdParam(), ...categoryRules(false), validate, c.updateCategory);

// departments
const departmentRules = (isCreate) => [
  isCreate ? body('name').trim().isLength({ min: 2, max: 100 }) : body('name').optional().trim().isLength({ min: 2, max: 100 }),
  body('description').optional().trim().isLength({ max: 500 }), body('district').optional().trim().isLength({ max: 100 }),
  body('officeAddress').optional().trim().isLength({ max: 300 }), body('contactEmail').optional({ values: 'falsy' }).isEmail(),
  body('contactNumber').optional().trim().isLength({ max: 20 }), body('isActive').optional().isBoolean().toBoolean(),
];
router.post('/departments', ...departmentRules(true), validate, c.createDepartment);
router.get('/departments', c.listDepartments);
router.put('/departments/:id', mongoIdParam(), ...departmentRules(false), validate, c.updateDepartment);

// audit logs (read-only)
router.get('/audit-logs', query('complaintId').optional().isMongoId(), query('actorId').optional().isMongoId(), ...page, validate, c.listAuditLogs);

// Extension 07: simulated clock, deterministic SLA escalation run, and full timeline
router.get('/escalation/clock', esc.getClockStatus);
router.post(
  '/escalation/clock/advance',
  body('days').optional().isFloat({ min: 0 }),
  body('hours').optional().isFloat({ min: 0 }),
  body('minutes').optional().isFloat({ min: 0 }),
  validate,
  esc.advanceClock
);
router.post(
  '/escalation/clock/set',
  body('timestamp').isISO8601().withMessage('timestamp must be a valid ISO date'),
  validate,
  esc.setClock
);
router.post('/escalation/clock/reset', esc.resetClock);
router.post('/escalation/run-sla', esc.triggerSlaEscalationCheck);
router.get('/complaints/:id/timeline', mongoIdParam(), validate, esc.getAdminComplaintTimeline);

export default router;
