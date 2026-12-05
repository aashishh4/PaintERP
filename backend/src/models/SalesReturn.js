import mongoose from 'mongoose';

const salesReturnItemSchema = new mongoose.Schema(
  {
    invoiceItemId: {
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
    shadeCode: {
      type: String,
      default: ''
    },
    shadeName: {
      type: String,
      default: ''
    },
    hsnCode: {
      type: String,
      default: '3209'
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryBatch',
      default: null
    },
    batchNumber: {
      type: String,
      default: 'STANDARD'
    },
    returnedQuantity: {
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
    taxAmount: {
      type: Number,
      default: 0
    },
    totalAmount: {
      type: Number,
      required: true
    },
    stockCondition: {
      type: String,
      enum: ['SELLABLE', 'DAMAGED'],
      default: 'SELLABLE'
    },
    inventoryAdjustedQty: {
      type: Number,
      default: 0
    },
    unitCost: {
      type: Number,
      default: 0
    }
  },
  { _id: true }
);

const salesReturnSchema = new mongoose.Schema(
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
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      required: true,
      index: true
    },
    invoiceNumber: {
      type: String,
      default: '',
      trim: true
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
      enum: ['DAMAGED', 'DEFECTIVE', 'WRONG_PRODUCT', 'EXCESS_QUANTITY', 'OTHER'],
      default: 'OTHER'
    },
    reason: {
      type: String,
      default: 'Defective / Excess Stock',
      trim: true,
      maxlength: 500
    },
    stockCondition: {
      type: String,
      enum: ['SELLABLE', 'DAMAGED'],
      default: 'SELLABLE'
    },
    goodsAccepted: {
      type: Boolean,
      default: true
    },
    goodsAcceptedAt: {
      type: Date,
      default: null
    },
    inventoryRestocked: {
      type: Boolean,
      default: false
    },
    isInterState: {
      type: Boolean,
      default: false
    },
    items: [salesReturnItemSchema],
    subTotal: {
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
    taxTotal: {
      type: Number,
      required: true,
      min: 0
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

salesReturnSchema.index({ sellerId: 1, returnNumber: 1 }, { unique: true });
salesReturnSchema.index({ sellerId: 1, returnDate: -1 });
salesReturnSchema.index({ sellerId: 1, invoiceId: 1, status: 1 });
salesReturnSchema.index(
  { sellerId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string' } }
  }
);

export const SalesReturn = mongoose.model('SalesReturn', salesReturnSchema);
