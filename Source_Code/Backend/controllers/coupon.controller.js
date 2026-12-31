import crypto from 'crypto';
import dayjs from 'dayjs';
import Coupon from '../models/coupon.model.js';
import User from '../models/user.model.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { withTransaction, sessionOpt } from '../utils/withTransaction.js';
import { logAudit } from '../services/audit.service.js';
import { COUPON_POINTS_PER_PERCENT, COUPON_VALID_DAYS } from '../config/constants.js';

/** Redeem reward points for a coupon. Cost = discountPercent * COUPON_POINTS_PER_PERCENT. */
export const createCoupon = asyncHandler(async (req, res) => {
  const { discountPercent } = req.body;
  const cost = discountPercent * COUPON_POINTS_PER_PERCENT;
  const coupon = await withTransaction(async (session) => {
    const opt = sessionOpt(session);
    const debited = await User.findOneAndUpdate({ _id: req.user._id, rewardPoints: { $gte: cost } }, { $inc: { rewardPoints: -cost } }, { new: true, ...opt });
    if (!debited) throw new ApiError(409, `Not enough reward points (need ${cost})`);
    return new Coupon({
      code: `SGS${crypto.randomBytes(4).toString('hex').toUpperCase()}`, discountPercent, userId: req.user._id,
      expiresAt: dayjs().add(COUPON_VALID_DAYS, 'day').toDate(),
    }).save(opt);
  });
  await logAudit({ actorId: req.user._id, actorType: req.user.role, entityType: 'Coupon', entityId: coupon._id, action: 'COUPON_CREATED', description: `${discountPercent}% coupon for ${cost} points` });
  sendSuccess(res, 201, 'Coupon created', { coupon });
});

export const listCoupons = asyncHandler(async (req, res) => {
  const coupons = await Coupon.find({ userId: req.user._id }).sort('-createdAt').limit(100).lean();
  sendSuccess(res, 200, 'Coupons fetched', { coupons, rewardPoints: req.user.rewardPoints });
});

export const redeemCoupon = asyncHandler(async (req, res) => {
  const c = await Coupon.findOneAndUpdate(
    { code: req.params.code.toUpperCase(), userId: req.user._id, isUsed: false, expiresAt: { $gt: new Date() } },
    { isUsed: true }, { new: true }
  );
  if (!c) throw new ApiError(404, 'Coupon not found, already used, or expired');
  await logAudit({ actorId: req.user._id, actorType: req.user.role, entityType: 'Coupon', entityId: c._id, action: 'COUPON_REDEEMED' });
  sendSuccess(res, 200, 'Coupon redeemed', { coupon: c });
});
