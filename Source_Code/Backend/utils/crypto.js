import crypto from 'crypto';
import { env } from '../config/env.js';
import ApiError from './ApiError.js';

const getKey = () => {
  if (!env.encryptionKey || env.encryptionKey.length !== 64) {
    throw new ApiError(503, 'Bank detail encryption is not configured (ENCRYPTION_KEY must be 64 hex chars)');
  }
  return Buffer.from(env.encryptionKey, 'hex');
};

export const encrypt = (plain) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), enc.toString('hex')].join(':');
};

export const decrypt = (payload) => {
  const [iv, tag, data] = payload.split(':').map((h) => Buffer.from(h, 'hex'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
};
