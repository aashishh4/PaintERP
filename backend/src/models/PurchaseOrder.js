import mongoose from 'mongoose';

const poItemSchema = new mongoose.Schema({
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
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  receivedQuantity: {
    type: Number,
    default: 0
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
});

const purchaseOrderSchema = new mongoose.Schema(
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
    poNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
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
    orderDate: {
      type: Date,
      default: Date.now
    },
    expectedDeliveryDate: {
      type: Date
    },
    status: {
      type: String,
      enum: ['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'COMPLETED', 'CANCELLED'],
      default: 'CONFIRMED',
      index: true
    },
    items: [poItemSchema],
    subtotal: {
      type: Number,
      required: true,
      min: 0
    },
    totalTax: {
      type: Number,
      required: true,
      min: 0
    },
    grandTotal: {
      type: Number,
      required: true,
      min: 0
    },
    termsAndConditions: {
      type: String,
      default: 'Delivery as per purchase order specifications. Standard quality warranty applies.'
    },
    remarks: {
      type: String,
      default: ''
    },
    convertedPurchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Purchase',
      default: null
    },
    sourceSystem: {
      type: String,
      default: '',
      trim: true
    },
    externalOrderId: {
      type: String,
      default: undefined,
      trim: true
    },
    externalOrderRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExternalOrder',
      default: null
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

purchaseOrderSchema.index({ sellerId: 1, poNumber: 1 }, { unique: true });
purchaseOrderSchema.index(
  { sellerId: 1, sourceSystem: 1, externalOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { externalOrderId: { $type: 'string' } }
  }
);

export const PurchaseOrder = mongoose.model('PurchaseOrder', purchaseOrderSchema);
