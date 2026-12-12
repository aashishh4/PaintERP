import mongoose from 'mongoose';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const gstPaymentSchema = new mongoose.Schema(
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
    challanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GSTChallan',
      required: true,
      index: true
    },
    cpin: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    cin: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    brn: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    bankCode: {
      type: String,
      trim: true,
      default: ''
    },
    bankName: {
      type: String,
      trim: true,
      default: ''
    },
    paymentMode: {
      type: String,
      enum: ['NET_BANKING', 'UPI', 'NEFT_RTGS', 'OTC', 'E_PAYMENT'],
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    idempotencyKey: {
      type: String,
      required: [true, 'Idempotency key is required'],
      trim: true
    },
    status: {
      type: String,
      enum: ['INITIATED', 'PENDING', 'SUCCESS', 'FAILED', 'RECONCILED'],
      default: 'INITIATED',
      index: true
    },
    initiatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    paidAt: {
      type: Date,
      default: null
    },
    reconciledAt: {
      type: Date,
      default: null
    },
    failureReason: {
      type: String,
      default: ''
    },
    receiptReference: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

gstPaymentSchema.index({ sellerId: 1, idempotencyKey: 1 }, { unique: true });
gstPaymentSchema.index({ sellerId: 1, gstin: 1, status: 1 });
gstPaymentSchema.index({ cpin: 1 });
gstPaymentSchema.index({ cin: 1 });

export const GSTPayment = mongoose.model('GSTPayment', gstPaymentSchema);
