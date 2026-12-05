import mongoose from 'mongoose';

const purchaseItemSchema = new mongoose.Schema(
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
      default: '',
      trim: true
    },
    shadeName: {
      type: String,
      default: '',
      trim: true
    },
    batchNumber: {
      type: String,
      required: true,
      trim: true
    },
    mfgDate: {
      type: Date,
      default: Date.now
    },
    expDate: {
      type: Date
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    sellableQuantity: {
      type: Number,
      default: undefined,
      min: 0
    },
    damagedQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },
    taxableAmount: {
      type: Number,
      required: true
    },
    gstRate: {
      type: Number,
      default: 18
    },
    cgstAmount: {
      type: Number,
      default: 0
    },
    sgstAmount: {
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

const purchaseSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    supplierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
      index: true
    },
    supplierName: {
      type: String,
      required: true
    },
    purchaseNumber: {
      type: String,
      required: true,
      trim: true
    },
    supplierInvoiceNumber: {
      type: String,
      trim: true
    },
    purchaseDate: {
      type: Date,
      default: Date.now
    },
    items: [purchaseItemSchema],
    subTotal: {
      type: Number,
      required: true,
      min: 0
    },
    taxTotal: {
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
      required: true,
      min: 0
    },
    paidAmount: {
      type: Number,
      default: 0
    },
    dueAmount: {
      type: Number,
      default: 0
    },
    paymentMode: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'CARD', 'CREDIT'],
      default: 'CASH'
    },
    bankAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BankAccount',
      default: null
    },
    paymentStatus: {
      type: String,
      enum: ['UNPAID', 'PARTIAL', 'PAID'],
      default: 'UNPAID'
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
    paymentVoucherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null
    },
    paymentVoucherNumber: {
      type: String,
      default: '',
      trim: true
    },
    clientRequestId: {
      type: String,
      trim: true,
      default: undefined
    },
    notes: {
      type: String
    }
  },
  {
    timestamps: true
  }
);

purchaseSchema.index({ sellerId: 1, purchaseNumber: 1 });
purchaseSchema.index({ sellerId: 1, purchaseDate: -1 });
purchaseSchema.index(
  { sellerId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string' } }
  }
);

export const Purchase = mongoose.model('Purchase', purchaseSchema);
