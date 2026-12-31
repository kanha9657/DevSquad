import crypto from 'crypto';
import bcrypt from 'bcryptjs';

export const generateOTP = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
export const hashOTP = (otp) => bcrypt.hash(otp, 8);
export const compareOTP = (otp, hash) => bcrypt.compare(otp, hash);
