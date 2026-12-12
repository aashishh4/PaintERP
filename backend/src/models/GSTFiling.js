import mongoose from 'mongoose';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const gstFilingSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: [true, 'Seller ID is required for tenant isolation'],
      index: true
    },
    gstin: {
      type: String,
      required: [true, 'GSTIN is required'],
      trim: true,
      uppercase: true,
      match: [GSTIN_REGEX, 'Invalid 15-character GSTIN format']
    },
    gstReturnId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GSTReturn',
      required: true,
      index: true
    },
    returnType: {
      type: String,
      enum: ['GSTR1', 'GSTR3B'],
      required: true
    },
    returnPeriod: {
      type: String,
      required: true,
      trim: true,
      match: [/^(0[1-9]|1[0-2])[0-9]{4}$/, 'Return period must be in MMYYYY format']
    },
    idempotencyKey: {
      type: String,
      required: [true, 'Idempotency key is required'],
      trim: true
    },
    gspProvider: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    gspReferenceId: {
      type: String,
      trim: true,
      default: ''
    },
    arn: {
      type: String,
      trim: true,
      default: ''
    },
    authMode: {
      type: String,
      enum: ['EVC', 'DSC', 'OTP', 'MOCK'],
      default: 'EVC'
    },
    status: {
      type: String,
      enum: ['INITIATED', 'SUBMITTED', 'POLLING', 'FILED', 'FAILED', 'TIMEOUT_UNCERTAIN'],
      default: 'INITIATED',
      index: true
    },
    attemptNumber: {
      type: Number,
      default: 1,
      min: 1
    },
    requestHash: {
      type: String,
      default: ''
    },
    responseSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    errorCode: {
      type: String,
      default: ''
    },
    errorMessage: {
      type: String,
      default: ''
    },
    authorizedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    authorizedAt: {
      type: Date,
      required: true
    },
    submittedAt: {
      type: Date,
      default: null
    },
    filedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

gstFilingSchema.index({ sellerId: 1, idempotencyKey: 1 }, { unique: true });
gstFilingSchema.index({ sellerId: 1, gstin: 1, returnType: 1, returnPeriod: 1 });
gstFilingSchema.index({ arn: 1 });

export const GSTFiling = mongoose.model('GSTFiling', gstFilingSchema);
