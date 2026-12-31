import Withdrawal from '../models/withdrawal.model.js';
import BankDetail from '../models/bankDetail.model.js';
import User from '../models/user.model.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess, getPagination, paginationMeta } from '../utils/apiResponse.js';
import { withTransaction, sessionOpt } from '../utils/withTransaction.js';
import { encrypt } from '../utils/crypto.js';
import { logAudit } from '../services/audit.service.js';
import { notifyUser } from '../services/notification.service.js';

// ---------- worker ----------
export const saveBankDetails = asyncHandler(async (req, res) => {
  const { bankName, accountNumber, ifscCode } = req.body;
  const doc = await BankDetail.findOneAndUpdate(
    { workerId: req.user._id },
    { bankName, accountNumberEncrypted: encrypt(accountNumber), accountLast4: accountNumber.slice(-4), ifscCode },
    { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
  );
  await logAudit({ actorId: req.user._id, actorType: 'worker', entityType: 'BankDetail', entityId: doc._id, action: 'BANK_DETAILS_UPDATED' });
  sendSuccess(res, 200, 'Bank details saved', { bankDetails: doc });
});

export const getBankDetails = asyncHandler(async (req, res) => {
  const doc = await BankDetail.findOne({ workerId: req.user._id });
  sendSuccess(res, 200, 'Bank details fetched', { bankDetails: doc });
});

export const requestWithdrawal = asyncHandler(async (req, res) => {
  const { amount } = req.body;
  if (!(await BankDetail.exists({ workerId: req.user._id }))) throw new ApiError(409, 'Add your bank details before requesting a withdrawal');
  const withdrawal = await withTransaction(async (session) => {
    const opt = sessionOpt(session);
    // Funds are held (deducted) immediately; refunded if rejected. Atomic balance check prevents overdraw.
    const debited = await User.findOneAndUpdate({ _id: req.user._id, balance: { $gte: amount } }, { $inc: { balance: -amount } }, { new: true, ...opt });
    if (!debited) throw new ApiError(409, 'Insufficient balance');
    return new Withdrawal({ workerId: req.user._id, amount }).save(opt);
  });
  await logAudit({ actorId: req.user._id, actorType: 'worker', entityType: 'Withdrawal', entityId: withdrawal._id, action: 'WITHDRAWAL_REQUESTED', description: `Requested ${amount}` });
  sendSuccess(res, 201, 'Withdrawal requested', { withdrawal });
});

export const history = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = { workerId: req.user._id };
  const [items, total] = await Promise.all([
    Withdrawal.find(filter).sort('-createdAt').skip(skip).limit(limit).lean(), Withdrawal.countDocuments(filter),
  ]);
  sendSuccess(res, 200, 'Withdrawal history fetched', { withdrawals: items, pagination: paginationMeta(page, limit, total) });
});

// ---------- admin ----------
export const adminList = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = req.query.status ? { status: req.query.status } : {};
  const [items, total] = await Promise.all([
    Withdrawal.find(filter).populate('workerId', 'username email').sort('-createdAt').skip(skip).limit(limit).lean(), Withdrawal.countDocuments(filter),
  ]);
  const ids = items.map((w) => w.workerId?._id).filter(Boolean);
  const banks = await BankDetail.find({ workerId: { $in: ids } }).lean();
  const bankMap = new Map(banks.map((b) => [String(b.workerId), { bankName: b.bankName, ifscCode: b.ifscCode, accountNumberMasked: `XXXXXX${b.accountLast4}` }]));
  const withdrawals = items.map((w) => ({ ...w, bank: bankMap.get(String(w.workerId?._id)) || null }));
  sendSuccess(res, 200, 'Withdrawals fetched', { withdrawals, pagination: paginationMeta(page, limit, total) });
});

export const adminStats = asyncHandler(async (_req, res) => {
  const stats = await Withdrawal.aggregate([
    { $match: { status: 'approved' } },
    { $group: { _id: { year: { $year: '$processedAt' }, month: { $month: '$processedAt' } }, totalAmount: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { '_id.year': -1, '_id.month': -1 } }, { $limit: 24 },
  ]);
  sendSuccess(res, 200, 'Monthly withdrawal statistics', { monthly: stats.map((s) => ({ year: s._id.year, month: s._id.month, totalAmount: s.totalAmount, count: s.count })) });
});

export const approve = asyncHandler(async (req, res) => {
  const w = await Withdrawal.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { status: 'approved', processedBy: req.user._id, processedAt: new Date() }, { new: true });
  if (!w) throw new ApiError(409, 'Withdrawal not found or already processed');
  await logAudit({ actorId: req.user._id, actorType: 'admin', entityType: 'Withdrawal', entityId: w._id, action: 'WITHDRAWAL_APPROVED', description: `Approved ${w.amount}` });
  await notifyUser({ userId: w.workerId, type: 'system', title: 'Withdrawal approved', message: `Your withdrawal of ${w.amount} was approved.`, sendMail: true });
  sendSuccess(res, 200, 'Withdrawal approved', { withdrawal: w });
});

export const reject = asyncHandler(async (req, res) => {
  const w = await withTransaction(async (session) => {
    const opt = sessionOpt(session);
    const doc = await Withdrawal.findOneAndUpdate(
      { _id: req.params.id, status: 'pending' },
      { status: 'rejected', rejectReason: req.body.reason, processedBy: req.user._id, processedAt: new Date() }, { new: true, ...opt }
    );
    if (!doc) throw new ApiError(409, 'Withdrawal not found or already processed');
    await User.updateOne({ _id: doc.workerId }, { $inc: { balance: doc.amount } }, opt); // refund held funds
    return doc;
  });
  await logAudit({ actorId: req.user._id, actorType: 'admin', entityType: 'Withdrawal', entityId: w._id, action: 'WITHDRAWAL_REJECTED', description: `Rejected ${w.amount}: ${req.body.reason}` });
  await notifyUser({ userId: w.workerId, type: 'system', title: 'Withdrawal rejected', message: `Your withdrawal of ${w.amount} was rejected: ${req.body.reason}. The amount was returned to your balance.`, sendMail: true });
  sendSuccess(res, 200, 'Withdrawal rejected and funds returned', { withdrawal: w });
});
