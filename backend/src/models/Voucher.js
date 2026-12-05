import mongoose from 'mongoose';

const voucherSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true
    },
    voucherNumber: {
      type: String,
      required: [true, 'Voucher number is required'],
      trim: true,
      uppercase: true
    },
    voucherType: {
      type: String,
      enum: [
        'SALES',
        'PURCHASE',
        'PAYMENT',
        'RECEIPT',
        'CONTRA',
        'JOURNAL',
        'DEBIT_NOTE',
        'CREDIT_NOTE',
        'PAYROLL',
        'STOCK_JOURNAL'
      ],
      required: true,
      index: true
    },
    voucherDate: {
      type: Date,
      default: Date.now,
      required: true,
      index: true
    },
    referenceNumber: {
      type: String,
      default: '',
      trim: true
    },
    narration: {
      type: String,
      default: '',
      trim: true
    },
    totalDebit: {
      type: Number,
      required: true,
      min: 0.01
    },
    totalCredit: {
      type: Number,
      required: true,
      min: 0.01
    },
    isReconciled: {
      type: Boolean,
      default: false
    },
    reconciledDate: {
      type: Date
    },
    status: {
      type: String,
      enum: ['POSTED', 'CANCELLED'],
      default: 'POSTED',
      index: true
    },
    fiscalYear: {
      type: String,
      default: '26-27',
      index: true
    },
    sourceEntity: {
      entityType: { type: String, default: '' },
      entityId: { type: mongoose.Schema.Types.ObjectId, default: null }
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

voucherSchema.index({ sellerId: 1, voucherNumber: 1 }, { unique: true });
voucherSchema.index({ sellerId: 1, voucherDate: -1 });
voucherSchema.index({ sellerId: 1, voucherType: 1, voucherDate: -1 });

export const Voucher = mongoose.model('Voucher', voucherSchema);
