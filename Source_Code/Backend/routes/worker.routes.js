import { Router } from 'express';
import { body, query } from 'express-validator';
import * as c from '../controllers/worker.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate, mongoIdParam } from '../middleware/validate.middleware.js';
import { uploadSingle } from '../middleware/upload.middleware.js';

const router = Router();
router.use(protect, authorize('worker'));

router.get('/dashboard', c.dashboard);
router.get('/complaints', query('status').optional().isString().isLength({ max: 20 }), validate, c.listComplaints);
router.patch('/availability', body('status').isIn(['available', 'offline']), validate, c.setAvailability);
router.post('/apply-leave',
  body('leaveFrom').isISO8601(), body('leaveTo').isISO8601(),
  body('reason').trim().isLength({ min: 3, max: 300 }), validate, c.applyLeave);
router.patch('/complaints/:id/start', mongoIdParam(), validate, c.startWork); // extra: Assigned -> In_Progress
router.post('/complaints/:id/complete', mongoIdParam(), uploadSingle('workImage'), body('note').optional().trim().isLength({ max: 500 }),
  body('latitude').optional().isFloat({ min: -90, max: 90 }), body('longitude').optional().isFloat({ min: -180, max: 180 }),
  validate, c.completeWork);
router.get('/salary', c.salary);

export default router;
