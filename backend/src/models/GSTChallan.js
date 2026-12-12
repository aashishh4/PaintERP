import mongoose from 'mongoose';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const taxHeadSchema = new mongoose.Schema(
  {
    tax: { type: Number, default: 0, min: 0 },
    interest: { type: Number, default: 0, min: 0 },
    penalty: { type: Number, default: 0, min: 0 },
    fee: { type: Number, default: 0, min: 0 },
    others: { type: Number, default: 0, min: 0 },
    total: { type: Number, default: 0, min: 0 }
  },
  { _id: false }
);

const gstChallanSchema = new mongoose.Schema(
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
      default: null
    },
    returnPeriod: {
      type: String,
      required: true,
      trim: true,
      match: [/^(0[1-9]|1[0-2])[0-9]{4}$/, 'Return period must be in MMYYYY format']
    },
    cpin: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    challanReason: {
      type: String,
      enum: ['MONTHLY_PAYMENT', 'DEMAND', 'OTHERS'],
      default: 'MONTHLY_PAYMENT'
    },
    taxBreakup: {
      cgst: { type: taxHeadSchema, default: () => ({}) },
      sgst: { type: taxHeadSchema, default: () => ({}) },
      igst: { type: taxHeadSchema, default: () => ({}) },
      cess: { type: taxHeadSchema, default: () => ({}) }
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    paymentMode: {
      type: String,
      enum: ['NET_BANKING', 'UPI', 'NEFT_RTGS', 'OTC', 'E_PAYMENT'],
      default: 'NET_BANKING'
    },
    idempotencyKey: {
      type: String,
      required: [true, 'Idempotency key is required'],
      trim: true
    },
    gspProvider: {
      type: String,
      default: 'MOCK',
      trim: true,
      uppercase: true
    },
    status: {
      type: String,
      enum: ['DRAFT', 'GENERATED', 'PAYMENT_PENDING', 'PAID', 'EXPIRED', 'FAILED', 'CANCELLED'],
      default: 'DRAFT',
      index: true
    },
    generatedAt: {
      type: Date,
      default: null
    },
    expiresAt: {
      type: Date,
      default: null
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  {
    timestamps: true
  }
);

gstChallanSchema.index({ sellerId: 1, idempotencyKey: 1 }, { unique: true });
gstChallanSchema.index({ sellerId: 1, gstin: 1, returnPeriod: 1 });
gstChallanSchema.index(
  { sellerId: 1, cpin: 1 },
  {
    unique: true,
    partialFilterExpression: { cpin: { $type: 'string', $gt: '' } }
  }
);

export const GSTChallan = mongoose.model('GSTChallan', gstChallanSchema);
