import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    userName: {
      type: String,
      default: 'System'
    },
    userRole: {
      type: String,
      default: ''
    },
    action: {
      type: String,
      enum: ['CREATE', 'UPDATE', 'DELETE', 'CANCEL', 'LOGIN', 'LOGOUT', 'EXPORT', 'APPROVE', 'REJECT'],
      required: true,
      index: true
    },
    module: {
      type: String,
      required: true,
      index: true
    },
    entityType: {
      type: String,
      default: ''
    },
    entityId: {
      type: String,
      default: ''
    },
    description: {
      type: String,
      required: true
    },
    ipAddress: {
      type: String,
      default: ''
    },
    changes: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    }
  },
  {
    timestamps: true
  }
);

auditLogSchema.index({ sellerId: 1, createdAt: -1 });
auditLogSchema.index({ sellerId: 1, module: 1, createdAt: -1 });

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
