import mongoose from 'mongoose';

const salesOrderSchema = new mongoose.Schema(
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
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    quotationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quotation',
      default: null
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
      index: true
    },
    customerDetails: {
      name: { type: String, required: true },
      tradeName: { type: String, default: '' },
      gstin: { type: String, default: '' },
      phone: { type: String, default: '' },
      address: { type: Object, default: {} }
    },
    orderDate: {
      type: Date,
      default: Date.now
    },
    expectedDeliveryDate: {
      type: Date
    },
    items: [
      {
        productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
        productName: { type: String, required: true },
        packSize: { type: String, required: true },
        shadeCode: { type: String, default: '' },
        shadeName: { type: String, default: '' },
        quantity: { type: Number, required: true, min: 1 },
        unitPrice: { type: Number, required: true },
        discountPercent: { type: Number, default: 0 },
        discountAmount: { type: Number, default: 0 },
        taxableAmount: { type: Number, required: true },
        gstRate: { type: Number, default: 18 },
        totalAmount: { type: Number, required: true }
      }
    ],
    totalTaxableAmount: { type: Number, required: true },
    totalTax: { type: Number, required: true },
    grandTotal: { type: Number, required: true },
    advancePaid: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['PENDING', 'CONFIRMED', 'DISPATCHED', 'CLOSED', 'CANCELLED'],
      default: 'PENDING',
      index: true
    },
    convertedInvoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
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
    notes: { type: String, default: '' }
  },
  {
    timestamps: true
  }
);

salesOrderSchema.index({ sellerId: 1, orderNumber: 1 }, { unique: true });
salesOrderSchema.index({ sellerId: 1, orderDate: -1 });
salesOrderSchema.index(
  { sellerId: 1, sourceSystem: 1, externalOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { externalOrderId: { $type: 'string' } }
  }
);

export const SalesOrder = mongoose.model('SalesOrder', salesOrderSchema);
