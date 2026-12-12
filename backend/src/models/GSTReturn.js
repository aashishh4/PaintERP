import mongoose from 'mongoose';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const validationIssueSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    field: { type: String, default: '' },
    message: { type: String, required: true },
    severity: { type: String, enum: ['ERROR', 'WARNING'], default: 'ERROR' }
  },
  { _id: false }
);

const gstReturnSchema = new mongoose.Schema(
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
    returnType: {
      type: String,
      enum: ['GSTR1', 'GSTR3B', 'GSTR2B'],
      required: true
    },
    returnPeriod: {
      type: String,
      required: true,
      trim: true,
      match: [/^(0[1-9]|1[0-2])[0-9]{4}$/, 'Return period must be in MMYYYY format']
    },
    financialYear: {
      type: String,
      required: true,
      trim: true
    },
    periodFrom: {
      type: Date,
      required: true
    },
    periodTo: {
      type: Date,
      required: true
    },
    status: {
      type: String,
      enum: ['DRAFT', 'VALIDATED', 'TAXPAYER_REVIEW', 'AUTHORIZED', 'SUBMITTED', 'FILED', 'FAILED'],
      default: 'DRAFT',
      index: true
    },
    payloadSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    summary: {
      taxableValue: { type: Number, default: 0 },
      cgst: { type: Number, default: 0 },
      sgst: { type: Number, default: 0 },
      igst: { type: Number, default: 0 },
      cess: { type: Number, default: 0 },
      itcCgst: { type: Number, default: 0 },
      itcSgst: { type: Number, default: 0 },
      itcIgst: { type: Number, default: 0 },
      itcCess: { type: Number, default: 0 },
      netPayable: { type: Number, default: 0 }
    },
    validationErrors: {
      type: [validationIssueSchema],
      default: []
    },
    validationWarnings: {
      type: [validationIssueSchema],
      default: []
    },
    validatedAt: {
      type: Date,
      default: null
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    authorizedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    authorizedAt: {
      type: Date,
      default: null
    },
    latestFilingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GSTFiling',
      default: null
    },
    arn: {
      type: String,
      trim: true,
      default: ''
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

gstReturnSchema.index(
  { sellerId: 1, gstin: 1, returnType: 1, returnPeriod: 1 },
  { unique: true }
);
gstReturnSchema.index({ sellerId: 1, status: 1, returnPeriod: -1 });

export const GSTReturn = mongoose.model('GSTReturn', gstReturnSchema);
