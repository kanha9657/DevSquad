import { Router } from 'express';
import { body, param } from 'express-validator';
import * as c from '../controllers/coupon.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { COUPON_DISCOUNT_OPTIONS } from '../config/constants.js';

const router = Router();
router.use(protect, authorize('citizen'));
router.post('/', body('discountPercent').isIn(COUPON_DISCOUNT_OPTIONS).withMessage(`discountPercent must be one of ${COUPON_DISCOUNT_OPTIONS.join(', ')}`), validate, c.createCoupon);
router.get('/', c.listCoupons);
router.post('/:code/redeem', param('code').matches(/^[A-Za-z0-9]{6,20}$/), validate, c.redeemCoupon);
export default router;
