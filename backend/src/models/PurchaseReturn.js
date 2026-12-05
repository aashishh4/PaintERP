import mongoose from 'mongoose';

const returnItemSchema = new mongoose.Schema(
  {
    purchaseItemId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },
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
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryBatch',
      default: null
    },
    batchNumber: {
      type: String,
      required: true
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
    unitCost: {
      type: Number,
      default: 0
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

const purchaseReturnSchema = new mongoose.Schema(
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
      default: null
    },
    returnNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    purchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Purchase',
      required: true,
      index: true
    },
    purchaseNumber: {
      type: String,
      default: '',
      trim: true
    },
    supplierInvoiceNumber: {
      type: String,
      default: '',
      trim: true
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
    returnDate: {
      type: Date,
      default: Date.now,
      index: true
    },
    returnType: {
      type: String,
      enum: ['FULL', 'PARTIAL'],
      default: 'PARTIAL'
    },
    reasonCategory: {
      type: String,
      enum: ['DAMAGED', 'DEFECTIVE', 'WRONG_PRODUCT', 'EXCESS_QUANTITY', 'QUALITY_REJECTION', 'OTHER'],
      default: 'OTHER'
    },
    reason: {
      type: String,
      default: 'Defective goods / Quality rejection / Excess supply',
      trim: true,
      maxlength: 500
    },
    isInterState: {
      type: Boolean,
      default: false
    },
    items: [returnItemSchema],
    taxableAmount: {
      type: Number,
      required: true,
      min: 0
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
    roundOff: {
      type: Number,
      default: 0
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    debitNoteVoucherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null
    },
    debitNoteVoucherNumber: {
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

purchaseReturnSchema.index({ sellerId: 1, returnNumber: 1 }, { unique: true });
purchaseReturnSchema.index({ sellerId: 1, returnDate: -1 });
purchaseReturnSchema.index({ sellerId: 1, purchaseId: 1, status: 1 });
purchaseReturnSchema.index(
  { sellerId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string' } }
  }
);

export const PurchaseReturn = mongoose.model('PurchaseReturn', purchaseReturnSchema);
