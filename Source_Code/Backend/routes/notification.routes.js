import { Router } from 'express';
import { query } from 'express-validator';
import * as c from '../controllers/notification.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { validate, mongoIdParam } from '../middleware/validate.middleware.js';

const router = Router();
router.use(protect);
router.get('/', query('unread').optional().isBoolean(), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 50 }), validate, c.list);
router.patch('/read-all', c.markAllRead); // before /:id
router.patch('/:id/read', mongoIdParam(), validate, c.markRead);
export default router;
