import mongoose from 'mongoose';

const expenseAttachmentSchema = new mongoose.Schema(
  {
    originalName: { type: String, default: '' },
    storedName: { type: String, default: '' },
    mimeType: { type: String, default: '' },
    size: { type: Number, default: 0 },
    sha256: { type: String, default: '' }
  },
  { _id: false }
);

const expenseSchema = new mongoose.Schema(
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
    expenseNumber: {
      type: String,
      required: [true, 'Expense number is required'],
      trim: true,
      uppercase: true
    },
    expenseDate: {
      type: Date,
      required: [true, 'Expense date is required'],
      default: Date.now,
      index: true
    },
    categoryCode: {
      type: String,
      required: [true, 'Expense category code is required'],
      trim: true,
      uppercase: true,
      index: true
    },
    categoryLabel: {
      type: String,
      required: [true, 'Expense category label is required'],
      trim: true
    },
    accountGroupName: {
      type: String,
      default: 'Indirect Expenses',
      trim: true
    },
    expenseLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountLedger',
      required: true,
      index: true
    },
    title: {
      type: String,
      required: [true, 'Expense title or description is required'],
      trim: true,
      maxlength: 200
    },
    amount: {
      type: Number,
      required: [true, 'Expense amount is required'],
      min: [0.01, 'Expense amount must be greater than zero']
    },
    paymentMode: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK', 'CHEQUE'],
      required: true,
      default: 'CASH'
    },
    paidAmount: {
      type: Number,
      required: true,
      min: 0
    },
    outstandingAmount: {
      type: Number,
      required: true,
      min: 0
    },
    paymentStatus: {
      type: String,
      enum: ['PAID', 'PARTIAL', 'UNPAID'],
      required: true,
      index: true
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      default: null,
      index: true
    },
    payeeName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 140
    },
    referenceNumber: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80
    },
    notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000
    },
    attachment: {
      type: expenseAttachmentSchema,
      default: null
    },
    voucherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
      index: true
    },
    voucherNumber: {
      type: String,
      default: '',
      trim: true
    },
    reversalVoucherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null
    },
    reversalVoucherNumber: {
      type: String,
      default: '',
      trim: true
    },
    status: {
      type: String,
      enum: ['POSTED', 'REVERSED'],
      default: 'POSTED',
      index: true
    },
    clientRequestId: {
      type: String,
      trim: true,
      default: undefined
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reversedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reversedAt: {
      type: Date,
      default: null
    },
    reversalReason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500
    }
  },
  {
    timestamps: true
  }
);

expenseSchema.index({ sellerId: 1, expenseNumber: 1 }, { unique: true });
expenseSchema.index({ sellerId: 1, expenseDate: -1, createdAt: -1 });
expenseSchema.index({ sellerId: 1, categoryCode: 1, expenseDate: -1 });
expenseSchema.index({ sellerId: 1, status: 1, expenseDate: -1 });
expenseSchema.index(
  { sellerId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string' } }
  }
);

export const Expense = mongoose.model('Expense', expenseSchema);
