import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import logger from '../utils/logger.js';

const cfg = env.email;

/** SMTP when SMTP_HOST is set; otherwise the legacy EMAIL_USER / EMAIL_PASSWORD Gmail setup. */
const configured = cfg.enabled && Boolean((cfg.host || cfg.user) && cfg.user && cfg.pass);

const transporter = configured
  ? nodemailer.createTransport({
      ...(cfg.host
        ? { host: cfg.host, port: cfg.port, secure: cfg.secure }
        : { service: 'gmail' }),
      auth: { user: cfg.user, pass: cfg.pass },
      pool: true,
      maxConnections: 3,
      maxMessages: 100,
      // A slow or dead SMTP server must never hang a request or a worker.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    })
  : null;

export const isEmailConfigured = () => Boolean(transporter);

/** "sai@gmail.com" -> "s***@gmail.com" (never log full addresses). */
export const maskEmail = (email = '') => {
  const [local, domain] = String(email).split('@');
  return domain ? `${local.slice(0, 1)}***@${domain}` : '***';
};

if (transporter) {
  transporter
    .verify()
    .then(() => logger.info(`[email] SMTP ready (${cfg.host || 'gmail'}) as ${maskEmail(cfg.user)}`))
    .catch((err) => logger.warn(`[email] SMTP verification failed: ${err.message}`));
} else {
  logger.warn(
    cfg.enabled
      ? '[email] SMTP is not configured (set SMTP_HOST/SMTP_USER/SMTP_PASS); emails will be skipped.'
      : '[email] Email sending is disabled (EMAIL_ENABLED=false).'
  );
}

const isPermanentError = (err) =>
  ['EAUTH', 'EENVELOPE'].includes(err.code) ||
  (err.responseCode >= 500 && err.responseCode < 600);

/**
 * Sends one email and never throws.
 * Returns { ok, messageId, error, permanent } so callers can decide whether to retry.
 */
export const sendEmailDetailed = async ({ to, subject, text, html }) => {
  if (!transporter) {
    return { ok: false, error: 'smtp_not_configured', permanent: true };
  }
  try {
    const info = await transporter.sendMail({
      from: cfg.from || `"${cfg.appName}" <${cfg.user}>`,
      to,
      subject,
      text,
      html,
    });
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    return { ok: false, error: err.message, permanent: isPermanentError(err) };
  }
};

/** Backwards-compatible boolean API (used by OTP emails). */
export const sendEmail = async (message) => {
  const result = await sendEmailDetailed(message);
  if (!result.ok) {
    logger.error(`[email] send failed to ${maskEmail(message.to)}: ${result.error}`);
  }
  return result.ok;
};

export const sendOtpEmail = (to, otp, purpose) =>
  sendEmail({
    to,
    subject: purpose === 'verify' ? 'Verify your Sahayak AI account' : 'Sahayak AI password reset code',
    text: `Your one-time code is ${otp}. It expires in 10 minutes. If you did not request this, ignore this email.`,
  });
