import { Router } from 'express';
import { body } from 'express-validator';
import * as c from '../controllers/auth.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { uploadSingle } from '../middleware/upload.middleware.js';
import { authLimiter, otpLimiter } from '../middleware/rateLimit.middleware.js';

const router = Router();

const email = body('email').isEmail().withMessage('Valid email required').normalizeEmail({ gmail_remove_dots: false });
const mobile = body('mobileNumber').optional({ values: 'falsy' }).matches(/^(\+91)?[6-9]\d{9}$/).withMessage('Invalid Indian mobile number');
const strongPassword = (field) =>
  body(field).isLength({ min: 8, max: 72 }).withMessage('Password must be 8-72 characters')
    .matches(/[A-Za-z]/).withMessage('Password needs a letter').matches(/\d/).withMessage('Password needs a digit');

router.post('/register', authLimiter,
  body('username').trim().isLength({ min: 2, max: 60 }).withMessage('Username must be 2-60 characters'),
  email, strongPassword('password'), mobile, validate, c.register);

router.post('/login', authLimiter, email, body('password').isString().notEmpty().withMessage('Password required'), validate, c.login);
router.post('/logout', protect, c.logout);
router.get('/me', protect, c.getMe);

router.put('/profile', protect, uploadSingle('profilePhoto'),
  body('username').optional().trim().isLength({ min: 2, max: 60 }),
  mobile, validate, c.updateProfile);

router.post('/forgot-password', otpLimiter, email, validate, c.forgotPassword);
router.post('/verify-otp', otpLimiter, email,
  body('otp').matches(/^\d{6}$/).withMessage('OTP must be 6 digits'),
  body('purpose').optional().isIn(['verify', 'reset']), validate, c.verifyOtp);
router.post('/reset-password', otpLimiter, body('resetToken').isString().notEmpty(), strongPassword('newPassword'), validate, c.resetPassword);

export default router;
