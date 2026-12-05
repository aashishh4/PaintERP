import mongoose from 'mongoose';

const invoiceItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true
    },
    productName: {
      type: String,
      required: true
    },
    packSize: {
      type: String,
      required: true
    },
    shadeCode: {
      type: String,
      default: ''
    },
    shadeName: {
      type: String,
      default: ''
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryBatch'
    },
    batchNumber: {
      type: String,
      default: ''
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },
    discountPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    discountAmount: {
      type: Number,
      default: 0
    },
    taxableAmount: {
      type: Number,
      required: true
    },
    hsnCode: {
      type: String,
      default: '3209'
    },
    gstRate: {
      type: Number,
      default: 18
    },
    cgstRate: {
      type: Number,
      default: 0
    },
    cgstAmount: {
      type: Number,
      default: 0
    },
    sgstRate: {
      type: Number,
      default: 0
    },
    sgstAmount: {
      type: Number,
      default: 0
    },
    igstRate: {
      type: Number,
      default: 0
    },
    igstAmount: {
      type: Number,
      default: 0
    },
    totalAmount: {
      type: Number,
      required: true
    }
  },
  { _id: true }
);

const invoiceSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    invoiceNumber: {
      type: String,
      required: true,
      trim: true
    },
    invoiceType: {
      type: String,
      enum: ['TAX_INVOICE', 'BILL_OF_SUPPLY'],
      default: 'TAX_INVOICE'
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
      index: true
    },
    buyerDetails: {
      name: { type: String, required: true },
      tradeName: { type: String, default: '' },
      gstin: { type: String, default: '', uppercase: true },
      stateCode: { type: String, required: true },
      stateName: { type: String, required: true },
      address: {
        street: { type: String, default: '' },
        city: { type: String, default: '' },
        state: { type: String, default: '' },
        pincode: { type: String, default: '' }
      },
      phone: { type: String, default: '' }
    },
    placeOfSupply: {
      type: String,
      required: true
    },
    isInterState: {
      type: Boolean,
      required: true,
      default: false
    },
    invoiceDate: {
      type: Date,
      default: Date.now
    },
    dueDate: {
      type: Date,
      default: null,
      index: true
    },
    items: [invoiceItemSchema],
    totalTaxableAmount: {
      type: Number,
      required: true
    },
    totalCgst: {
      type: Number,
      default: 0
    },
    totalSgst: {
      type: Number,
      default: 0
    },
    totalIgst: {
      type: Number,
      default: 0
    },
    totalTax: {
      type: Number,
      required: true,
      default: 0
    },
    roundOff: {
      type: Number,
      default: 0
    },
    grandTotal: {
      type: Number,
      required: true
    },
    paidAmount: {
      type: Number,
      default: 0
    },
    advanceAdjustedAmount: {
      type: Number,
      default: 0
    },
    advanceLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountLedger',
      default: null
    },
    dueAmount: {
      type: Number,
      required: true
    },
    paymentStatus: {
      type: String,
      enum: ['UNPAID', 'PARTIAL', 'PAID'],
      default: 'UNPAID'
    },
    paymentMode: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'CREDIT', 'SPLIT'],
      default: 'CASH'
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
    voucherNumber: {
      type: String,
      default: '',
      trim: true
    },
    clientRequestId: {
      type: String,
      trim: true,
      default: undefined
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'CANCELLED'],
      default: 'ACTIVE'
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
    cancelledAt: {
      type: Date,
      default: null
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    cancellationReason: {
      type: String,
      default: '',
      trim: true
    },
    eWayBillRequired: {
      type: Boolean,
      default: false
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

invoiceSchema.index({ sellerId: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ sellerId: 1, invoiceDate: -1 });
invoiceSchema.index({ sellerId: 1, dueDate: 1 });
invoiceSchema.index({ sellerId: 1, paymentStatus: 1, dueDate: 1 });
invoiceSchema.index(
  { sellerId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string' } }
  }
);

export const Invoice = mongoose.model('Invoice', invoiceSchema);
