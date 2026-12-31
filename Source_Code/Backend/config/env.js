import dotenv from 'dotenv';
dotenv.config();

const required = ['MONGO_URI', 'JWT_SECRET', 'CLIENT_URL', 'AI_SERVICE_URL', 'AI_SERVICE_API_KEY'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}
if (process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET must be at least 32 characters long');
  process.exit(1);
}

const nodeEnv = process.env.NODE_ENV || 'development';

const toBool = (value, fallback) =>
  value === undefined || value === '' ? fallback : ['true', '1', 'yes'].includes(String(value).toLowerCase());

const toInt = (value, fallback) =>
  value === undefined || value === '' || !Number.isFinite(Number(value)) ? fallback : Number(value);

const clientUrls = process.env.CLIENT_URL.split(',').map((s) => s.trim()).filter(Boolean);
const smtpPort = toInt(process.env.SMTP_PORT, 587);

export const env = Object.freeze({
  nodeEnv,
  isProd: nodeEnv === 'production',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientUrls,
  aiServiceUrl: (process.env.AI_SERVICE_URL || '').trim().replace(/\/+$/, ''),
  aiServiceApiKey: process.env.AI_SERVICE_API_KEY,
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  emailUser: process.env.EMAIL_USER,
  emailPassword: process.env.EMAIL_PASSWORD,
  encryptionKey: process.env.ENCRYPTION_KEY,
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',

  // Email notifications. SMTP_* is preferred; EMAIL_USER / EMAIL_PASSWORD keep working (Gmail).
  email: {
    enabled: toBool(process.env.EMAIL_ENABLED, true),
    appName: process.env.APP_NAME || 'Sahayak AI',
    host: process.env.SMTP_HOST || undefined,
    port: smtpPort,
    secure: toBool(process.env.SMTP_SECURE, smtpPort === 465),
    user: process.env.SMTP_USER || process.env.EMAIL_USER,
    pass: process.env.SMTP_PASS || process.env.EMAIL_PASSWORD,
    from: process.env.EMAIL_FROM || undefined,
    timezone: process.env.EMAIL_TIMEZONE || 'Asia/Kolkata',
    frontendUrl: (process.env.FRONTEND_URL || clientUrls[0] || '').replace(/\/$/, ''),
    // "{id}" is replaced with the complaint _id. Must match your React routes.
    links: {
      citizen: process.env.EMAIL_LINK_CITIZEN || '/complaints/{id}',
      officer: process.env.EMAIL_LINK_OFFICER || '/officer/complaints/{id}',
      worker: process.env.EMAIL_LINK_WORKER || '/worker/complaints/{id}',
      admin: process.env.EMAIL_LINK_ADMIN || '/admin/complaints/{id}',
    },
    maxAttempts: Math.max(1, toInt(process.env.EMAIL_MAX_ATTEMPTS, 3)),
    retryDelayMs: Math.max(0, toInt(process.env.EMAIL_RETRY_DELAY_MS, 3000)),
    dedupeWindowSeconds: Math.max(0, toInt(process.env.EMAIL_DEDUPE_WINDOW_SECONDS, 60)),
    // Comma-separated notification types that stay in-app only, e.g. "new_complaint".
    disabledTypes: (process.env.EMAIL_DISABLED_TYPES || '').split(',').map((s) => s.trim()).filter(Boolean),
  },
});
