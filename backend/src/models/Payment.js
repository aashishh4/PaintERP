import mongoose from 'mongoose';

const paymentAllocationSchema = new mongoose.Schema(
  {
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      required: true
    },
    invoiceNumber: {
      type: String,
      required: true,
      trim: true
    },
    allocatedAmount: {
      type: Number,
      required: true,
      min: 0.01
    }
  },
  { _id: true }
);

const paymentSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
      index: true
    },
    partyName: {
      type: String,
      required: true
    },
    paymentType: {
      type: String,
      enum: ['RECEIPT', 'PAYMENT'],
      default: 'RECEIPT',
      required: true
    },
    voucherNumber: {
      type: String,
      required: true,
      trim: true
    },
    paymentDate: {
      type: Date,
      default: Date.now
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01
    },
    paymentMode: {
      type: String,
      enum: ['CASH', 'BANK_TRANSFER', 'NEFT', 'RTGS', 'IMPS', 'UPI', 'CHEQUE'],
      default: 'UPI'
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: ''
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice'
    },
    allocations: [paymentAllocationSchema],
    unallocatedAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'CANCELLED'],
      default: 'ACTIVE',
      index: true
    },
    isCancelled: {
      type: Boolean,
      default: false,
      index: true
    },
    cancellationReason: {
      type: String,
      default: '',
      trim: true
    },
    cancelledAt: {
      type: Date,
      default: null
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    cancellationVoucherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null
    },
    cancellationVoucherNumber: {
      type: String,
      default: '',
      trim: true
    },
    bankAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BankAccount',
      default: null
    },
    voucherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null
    },
    clientRequestId: {
      type: String,
      trim: true,
      default: undefined
    },
    notes: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

paymentSchema.index({ sellerId: 1, paymentDate: -1 });
paymentSchema.index({ sellerId: 1, partyId: 1, paymentDate: -1 });
paymentSchema.index({ sellerId: 1, voucherNumber: 1 });
paymentSchema.index({ sellerId: 1, status: 1 });
paymentSchema.index(
  { sellerId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string' } }
  }
);

export const Payment = mongoose.model('Payment', paymentSchema);
