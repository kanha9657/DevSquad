import rateLimit from 'express-rate-limit';

const make = (windowMs, max, message) =>
  rateLimit({
    windowMs, max, standardHeaders: true, legacyHeaders: false,
    message: { success: false, message, errors: [] },
  });

export const globalLimiter = make(15 * 60 * 1000, 500, 'Too many requests, please try again later');
export const authLimiter = make(15 * 60 * 1000, 20, 'Too many attempts, please try again in 15 minutes');
export const otpLimiter = make(15 * 60 * 1000, 8, 'Too many OTP requests, please try again later');
export const complaintLimiter = make(60 * 60 * 1000, 20, 'Complaint submission limit reached, please try later');
