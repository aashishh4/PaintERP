import mongoose from 'mongoose';

const externalOrderAuditLogSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExternalOrder',
      required: true,
      index: true
    },
    externalOrderId: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    companySellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null,
      index: true
    },
    eventType: {
      type: String,
      enum: [
        'ORDER_RECEIVED',
        'DISTRICT_IDENTIFIED',
        'DISTRIBUTOR_ASSIGNED',
        'DISTRIBUTOR_ACCEPTED',
        'DISTRIBUTOR_REJECTED',
        'DISTRIBUTOR_UNABLE_TO_FULFIL',
        'COMPANY_FALLBACK',
        'BILLING_OWNER_IDENTIFIED',
        'INVOICE_GENERATED',
        'PAYMENT_RECORDED',
        'ORDER_COMPLETED',
        'ORDER_CANCELLED',
        'SYNC_UPDATED'
      ],
      required: true,
      index: true
    },
    previousStatus: { type: String, default: '', trim: true },
    newStatus: { type: String, default: '', trim: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    userRole: { type: String, default: 'SYSTEM', trim: true },
    reason: { type: String, default: '', trim: true },
    source: {
      type: String,
      enum: ['NTP_SYNC', 'DISTRIBUTOR_ACTION', 'COMPANY_ACTION', 'BILLING', 'SYSTEM'],
      default: 'SYSTEM'
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    }
  },
  {
    timestamps: true
  }
);

const preventMutation = function (next) {
  next(new Error('ExternalOrderAuditLog records are immutable and cannot be modified or deleted.'));
};

externalOrderAuditLogSchema.pre('save', function (next) {
  if (!this.isNew) {
    return next(new Error('ExternalOrderAuditLog records are immutable and cannot be modified.'));
  }
  return next();
});
externalOrderAuditLogSchema.pre('updateOne', preventMutation);
externalOrderAuditLogSchema.pre('updateMany', preventMutation);
externalOrderAuditLogSchema.pre('findOneAndUpdate', preventMutation);
externalOrderAuditLogSchema.pre('replaceOne', preventMutation);
externalOrderAuditLogSchema.pre('findOneAndReplace', preventMutation);
externalOrderAuditLogSchema.pre('deleteOne', preventMutation);
externalOrderAuditLogSchema.pre('deleteMany', preventMutation);
externalOrderAuditLogSchema.pre('findOneAndDelete', preventMutation);
externalOrderAuditLogSchema.pre('bulkWrite', preventMutation);

externalOrderAuditLogSchema.index({ orderId: 1, createdAt: 1 });
externalOrderAuditLogSchema.index({ companySellerId: 1, createdAt: -1 });

export const ExternalOrderAuditLog = mongoose.model(
  'ExternalOrderAuditLog',
  externalOrderAuditLogSchema
);
