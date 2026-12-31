import AuditLog from '../models/auditLog.model.js';
import logger from '../utils/logger.js';

/** Appends an audit entry. Never throws: audit failure is logged but must not break the request. */
export const logAudit = async (entry) => {
  try {
    return await AuditLog.create(entry);
  } catch (err) {
    logger.error(`AUDIT WRITE FAILED (${entry.action}): ${err.message}`);
    return null;
  }
};
