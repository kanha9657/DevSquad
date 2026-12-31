import { Router } from 'express';
import { body, query } from 'express-validator';
import * as c from '../controllers/solution.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate, mongoIdParam } from '../middleware/validate.middleware.js';

const router = Router();
router.use(protect);
router.post('/', authorize('admin'),
  body('category').trim().isLength({ min: 2, max: 100 }), body('solution').trim().isLength({ min: 10, max: 5000 }), validate, c.createSolution);
router.get('/', query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 50 }), query('category').optional().isString().isLength({ max: 100 }), validate, c.listSolutions);
router.post('/:id/like', authorize('citizen', 'officer', 'worker', 'admin'), mongoIdParam(), validate, c.like);
router.post('/:id/dislike', authorize('citizen', 'officer', 'worker', 'admin'), mongoIdParam(), validate, c.dislike);
export default router;
