import { AuditLog } from '../models/AuditLog.js';

export const logAuditEvent = async ({
  sellerId,
  userId = null,
  userName = 'System',
  userRole = '',
  action,
  module,
  entityType = '',
  entityId = '',
  description,
  ipAddress = '',
  changes = null
}) => {
  try {
    if (!sellerId) return;
    await AuditLog.create({
      sellerId,
      userId,
      userName,
      userRole,
      action,
      module,
      entityType,
      entityId,
      description,
      ipAddress,
      changes
    });
  } catch (error) {
    console.error('[AuditLog] Failed to record audit log:', error.message);
  }
};
