import { Router } from 'express';
import { body } from 'express-validator';
import * as c from '../controllers/internal.controller.js';
import { serviceAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();
router.use(serviceAuth);

router.get('/categories', c.policies);
router.post('/analyze', body('complaintId').isMongoId(), body('data').isObject(), validate, c.analyzeResult);
router.post('/duplicate-check',
  body('complaintId').isMongoId(), validate, c.duplicateCandidates);
router.post('/predict-sla', body('categoryId').optional().isMongoId(), body('departmentId').optional().isMongoId(), validate, c.slaStats);
router.post('/execute-action', body('complaintId').isMongoId(), body('action').isString().isLength({ max: 50 }), body('reason').optional().isString().isLength({ max: 500 }), validate, c.executeAction);

export default router;
