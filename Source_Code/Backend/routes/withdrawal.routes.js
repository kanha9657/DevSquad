import { Router } from 'express';
import { body, query } from 'express-validator';
import * as c from '../controllers/withdrawal.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate, mongoIdParam } from '../middleware/validate.middleware.js';

// Worker router: mounted at /api/v1/withdrawals
const router = Router();
router.use(protect, authorize('worker'));
router.put('/bank-details',
  body('bankName').trim().isLength({ min: 2, max: 80 }),
  body('accountNumber').matches(/^\d{9,18}$/).withMessage('Account number must be 9-18 digits'),
  body('ifscCode').trim().toUpperCase().matches(/^[A-Z]{4}0[A-Z0-9]{6}$/).withMessage('Invalid IFSC code'),
  validate, c.saveBankDetails);
router.get('/bank-details', c.getBankDetails);
router.post('/', body('amount').isFloat({ min: 1, max: 1000000 }).toFloat(), validate, c.requestWithdrawal);
router.get('/history', query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 50 }), validate, c.history);
export default router;

// Admin router: mounted at /api/v1/admin/withdrawals
export const adminWithdrawalRouter = Router();
adminWithdrawalRouter.use(protect, authorize('admin'));
adminWithdrawalRouter.get('/', query('status').optional().isIn(['pending', 'approved', 'rejected']), query('page').optional().isInt({ min: 1 }), validate, c.adminList);
adminWithdrawalRouter.get('/stats', c.adminStats);
adminWithdrawalRouter.patch('/:id/approve', mongoIdParam(), validate, c.approve);
adminWithdrawalRouter.patch('/:id/reject', mongoIdParam(), body('reason').trim().isLength({ min: 3, max: 300 }), validate, c.reject);
