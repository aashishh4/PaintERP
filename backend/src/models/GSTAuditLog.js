import mongoose from 'mongoose';

const gstAuditLogSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: [true, 'Seller ID is required for tenant isolation'],
      index: true
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      index: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    userRole: {
      type: String,
      required: true
    },
    action: {
      type: String,
      enum: [
        'RETURN_PREPARED',
        'RETURN_VALIDATED',
        'RETURN_REVIEWED',
        'FILING_AUTHORIZED',
        'FILING_SUBMITTED',
        'FILING_SUCCEEDED',
        'FILING_FAILED',
        'CHALLAN_GENERATED',
        'PAYMENT_INITIATED',
        'PAYMENT_RECONCILED',
        'PAYMENT_FAILED',
        'GSTR1_VIEWED',
        'GSTR1_EXPORTED',
        'GSTR3B_VIEWED',
        'EWAY_GENERATED',
        'CONFIG_UPDATED'
      ],
      required: true,
      index: true
    },
    entityType: {
      type: String,
      required: true
    },
    entityId: {
      type: String,
      default: ''
    },
    returnPeriod: {
      type: String,
      default: ''
    },
    idempotencyKey: {
      type: String,
      default: ''
    },
    status: {
      type: String,
      enum: ['SUCCESS', 'FAILURE', 'WARNING'],
      default: 'SUCCESS'
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    ipAddress: {
      type: String,
      default: ''
    },
    userAgent: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

// Enforce immutability of GST compliance audit records
const preventMutation = function (next) {
  next(new Error('GSTAuditLog records are immutable and cannot be modified or deleted.'));
};

gstAuditLogSchema.pre('save', function (next) {
  if (!this.isNew) {
    return next(new Error('GSTAuditLog records are immutable and cannot be modified.'));
  }
  return next();
});

gstAuditLogSchema.pre('updateOne', preventMutation);
gstAuditLogSchema.pre('updateMany', preventMutation);
gstAuditLogSchema.pre('findOneAndUpdate', preventMutation);
gstAuditLogSchema.pre('replaceOne', preventMutation);
gstAuditLogSchema.pre('findOneAndReplace', preventMutation);
gstAuditLogSchema.pre('deleteOne', preventMutation);
gstAuditLogSchema.pre('deleteMany', preventMutation);
gstAuditLogSchema.pre('findOneAndDelete', preventMutation);
gstAuditLogSchema.pre('bulkWrite', preventMutation);

gstAuditLogSchema.index({ sellerId: 1, createdAt: -1 });
gstAuditLogSchema.index({ sellerId: 1, gstin: 1, action: 1, createdAt: -1 });

export const GSTAuditLog = mongoose.model('GSTAuditLog', gstAuditLogSchema);
