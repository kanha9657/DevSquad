import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import dayjs from 'dayjs';
import User from '../models/user.model.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { generateOTP, hashOTP, compareOTP } from '../utils/generateOTP.js';
import { sendOtpEmail } from '../services/email.service.js';
import { uploadImages } from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { OTP_TTL_MINUTES, OTP_MAX_ATTEMPTS } from '../config/constants.js';
import { logAudit } from '../services/audit.service.js';

const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

const issueToken = (res, user) => {
  const token = jwt.sign({ id: user._id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn, algorithm: 'HS256' });
  const { exp } = jwt.decode(token);
  res.cookie('token', token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    maxAge: exp * 1000 - Date.now(),
    path: '/',
  });
};

const setOtp = async (user, purpose) => {
  const otp = generateOTP();
  user.otpHash = await hashOTP(otp);
  user.otpExpiry = dayjs().add(OTP_TTL_MINUTES, 'minute').toDate();
  user.otpPurpose = purpose;
  user.otpAttempts = 0;
  await user.save();
  await sendOtpEmail(user.email, otp, purpose);
};

export const register = asyncHandler(async (req, res) => {
  const { username, email, password, mobileNumber } = req.body;
  if (await User.exists({ email: email.toLowerCase() })) throw new ApiError(409, 'An account with this email already exists');

  // role is NEVER taken from the request: public registration creates citizens only.
  const user = await User.create({
    username, email, password, mobileNumber, role: 'citizen', isVerified: !env.requireEmailVerification,
  });
  if (env.requireEmailVerification) {
    await setOtp(user, 'verify');
    return sendSuccess(res, 201, 'Registered. Check your email for the verification OTP.', { user });
  }
  issueToken(res, user);
  sendSuccess(res, 201, 'Registration successful', { user });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
  const ok = user ? await user.comparePassword(password) : (await bcrypt.compare(password, DUMMY_HASH), false);
  if (!ok) throw new ApiError(401, 'Invalid email or password');
  if (user.isBlocked) throw new ApiError(403, 'Your account has been blocked. Please contact support.');
  if (!user.isVerified) throw new ApiError(403, 'Email not verified. Please verify with the OTP sent to your email.');

  user.isOnline = true;
  user.lastSeen = new Date();
  await user.save();
  issueToken(res, user);
  sendSuccess(res, 200, 'Login successful', { user });
});

export const logout = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { isOnline: false, lastSeen: new Date() });
  res.clearCookie('token', { httpOnly: true, secure: env.isProd, sameSite: env.isProd ? 'none' : 'lax', path: '/' });
  sendSuccess(res, 200, 'Logged out');
});

export const getMe = asyncHandler(async (req, res) => sendSuccess(res, 200, 'Profile fetched', { user: req.user }));

export const updateProfile = asyncHandler(async (req, res) => {
  const { username, mobileNumber } = req.body;
  if (username !== undefined) req.user.username = username;
  if (mobileNumber !== undefined) req.user.mobileNumber = mobileNumber;
  if (req.file) [req.user.profilePhoto] = await uploadImages([req.file], 'sahayak/profiles');
  await req.user.save();
  sendSuccess(res, 200, 'Profile updated', { user: req.user });
});

const GENERIC_FORGOT = 'If an account exists for this email, an OTP has been sent.';

export const forgotPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() });
  if (user && !user.isBlocked) await setOtp(user, 'reset');
  sendSuccess(res, 200, GENERIC_FORGOT); // same response whether or not the account exists
});

export const verifyOtp = asyncHandler(async (req, res) => {
  const { email, otp, purpose = 'reset' } = req.body;
  const bad = new ApiError(400, 'Invalid or expired OTP');
  const user = await User.findOne({ email: email.toLowerCase() }).select('+otpHash +otpExpiry +otpPurpose +otpAttempts');
  if (!user || !user.otpHash || user.otpPurpose !== purpose || !user.otpExpiry || user.otpExpiry < new Date()) throw bad;
  if (user.otpAttempts >= OTP_MAX_ATTEMPTS) throw new ApiError(429, 'Too many wrong attempts. Request a new OTP.');

  if (!(await compareOTP(otp, user.otpHash))) {
    await User.updateOne({ _id: user._id }, { $inc: { otpAttempts: 1 } });
    throw bad;
  }
  user.otpHash = undefined; user.otpExpiry = undefined; user.otpPurpose = undefined; user.otpAttempts = 0;

  if (purpose === 'verify') {
    user.isVerified = true;
    await user.save();
    return sendSuccess(res, 200, 'Email verified');
  }
  await user.save();
  const resetToken = jwt.sign({ id: user._id, purpose: 'password-reset' }, env.jwtSecret, { expiresIn: '10m', algorithm: 'HS256' });
  sendSuccess(res, 200, 'OTP verified', { resetToken });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { resetToken, newPassword } = req.body;
  let decoded;
  try {
    decoded = jwt.verify(resetToken, env.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new ApiError(400, 'Reset session expired. Start again.');
  }
  if (decoded.purpose !== 'password-reset') throw new ApiError(400, 'Invalid reset token');
  const user = await User.findById(decoded.id);
  if (!user) throw new ApiError(400, 'Invalid reset token');
  if (user.passwordChangedAt && Math.floor(user.passwordChangedAt.getTime() / 1000) >= decoded.iat) {
    throw new ApiError(400, 'Reset token already used');
  }
  user.password = newPassword;
  user.passwordChangedAt = new Date();
  await user.save();
  await logAudit({ actorId: user._id, actorType: user.role, entityType: 'User', entityId: user._id, action: 'PASSWORD_RESET', source: 'api' });
  sendSuccess(res, 200, 'Password reset successful. Please log in.');
});
