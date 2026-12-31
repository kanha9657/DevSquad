import { env } from '../config/env.js';

const cfg = env.email;
const TAGLINE = 'Agentic AI-Powered Grievance Redressal System';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** "Pending_Review" -> "Pending Review" */
export const humanizeStatus = (status) => String(status || '').replace(/_/g, ' ');

export const formatDateTime = (date = new Date()) =>
  new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: cfg.timezone,
    timeZoneName: 'short',
  }).format(new Date(date));

/** Link to the complaint (per role) or to the app when the notification has no complaint. */
export const buildLink = ({ role, complaintId }) => {
  const base = cfg.frontendUrl;
  if (!base) return null;
  if (!complaintId) return base;
  const pattern = cfg.links[role] || cfg.links.citizen;
  return `${base}${pattern.replace('{id}', encodeURIComponent(String(complaintId)))}`;
};

const COPY = {
  citizen: {
    intro:
      'This email is to inform you about an update regarding your grievance registered with our Grievance Redressal System.',
    closing:
      'Our team is committed to reviewing and resolving your grievance in a timely and transparent manner. You can log in to your account to view the latest updates and track the progress of your complaint.',
    button: 'View Complaint / Track Status',
  },
  officer: {
    intro:
      'This email is to inform you about an update that may need your attention in the Grievance Redressal System.',
    closing:
      'Please log in to your account to review the details and take the necessary action.',
    button: 'Open Complaint',
  },
  worker: {
    intro:
      'This email is to inform you about an update related to your work in the Grievance Redressal System.',
    closing:
      'Please log in to your account to view the details of your assignment and keep the status up to date.',
    button: 'View Assignment',
  },
};
COPY.admin = COPY.officer;

/**
 * Builds { subject, html, text } for one in-app notification.
 * complaint = { ticketId, status } | null
 */
export const renderNotificationEmail = ({ recipient, notification, complaint }) => {
  const copy = COPY[recipient.role] || COPY.citizen;
  const name = recipient.username || 'User';
  const when = formatDateTime(notification.createdAt);
  const link = buildLink({ role: recipient.role, complaintId: notification.complaintId });
  const button = notification.complaintId ? copy.button : 'Open Dashboard';

  const rows = [['Subject', notification.title]];
  if (complaint?.ticketId) rows.push(['Complaint ID', complaint.ticketId]);
  if (complaint?.status) rows.push(['Current Status', humanizeStatus(complaint.status)]);
  rows.push(['Message', notification.message], ['Date & Time', when]);

  const subject = `[${cfg.appName}] ${notification.title}${complaint?.ticketId ? ` - ${complaint.ticketId}` : ''}`;

  const text = [
    `Dear ${name},`,
    '',
    'We hope you are doing well.',
    copy.intro,
    '',
    'Notification Details',
    ...rows.map(([label, value]) => `- ${label}: ${value}`),
    '',
    copy.closing,
    link ? `${button}: ${link}` : '',
    '',
    'If you have any questions or need further assistance, please contact our support team through the application.',
    'Thank you for your patience and for giving us the opportunity to serve you better.',
    '',
    'Best regards,',
    'Grievance Redressal Team',
    `${cfg.appName} - ${TAGLINE}`,
    '',
    'This is an automated email notification. Please do not reply directly to this email.',
  ]
    .filter((line, i, all) => !(line === '' && all[i - 1] === ''))
    .join('\n');

  const detailRows = rows
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#6b7280;font-size:14px;width:140px;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#111827;font-size:14px;vertical-align:top;">${escapeHtml(value)}</td>
        </tr>`
    )
    .join('');

  const buttonHtml = link
    ? `
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;">
          <tr><td style="background:#2563eb;border-radius:6px;">
            <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 22px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">${escapeHtml(button)}</a>
          </td></tr>
        </table>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden;">
        <tr><td style="background:#1e3a8a;padding:20px 24px;">
          <div style="color:#ffffff;font-size:22px;font-weight:700;">${escapeHtml(cfg.appName)}</div>
          <div style="color:#bfdbfe;font-size:13px;margin-top:2px;">${escapeHtml(TAGLINE)}</div>
        </td></tr>
        <tr><td style="padding:24px;color:#111827;font-size:15px;line-height:1.6;">
          <p style="margin:0 0 12px;">Dear ${escapeHtml(name)},</p>
          <p style="margin:0 0 12px;">We hope you are doing well.</p>
          <p style="margin:0 0 16px;">${escapeHtml(copy.intro)}</p>
          <h3 style="margin:0 0 8px;font-size:16px;color:#1e3a8a;">Notification Details</h3>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:6px;border-collapse:separate;">${detailRows}
          </table>
          <p style="margin:20px 0 0;">${escapeHtml(copy.closing)}</p>${buttonHtml}
          <p style="margin:0 0 12px;">If you have any questions or need further assistance, please contact our support team through the application.</p>
          <p style="margin:0 0 20px;">Thank you for your patience and for giving us the opportunity to serve you better.</p>
          <p style="margin:0;">Best regards,<br><strong>Grievance Redressal Team</strong><br>${escapeHtml(cfg.appName)} - ${escapeHtml(TAGLINE)}</p>
        </td></tr>
        <tr><td style="background:#f9fafb;padding:14px 24px;color:#6b7280;font-size:12px;">
          This is an automated email notification. Please do not reply directly to this email.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
};
