import mongoose from 'mongoose';

const quotationSchema = new mongoose.Schema(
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
    quotationNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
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
    date: {
      type: Date,
      default: Date.now
    },
    validUntil: {
      type: Date,
      required: true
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
    status: {
      type: String,
      enum: ['DRAFT', 'SENT', 'ACCEPTED', 'EXPIRED', 'CONVERTED'],
      default: 'DRAFT',
      index: true
    },
    notes: { type: String, default: '' }
  },
  {
    timestamps: true
  }
);

quotationSchema.index({ sellerId: 1, quotationNumber: 1 }, { unique: true });
quotationSchema.index({ sellerId: 1, date: -1 });

export const Quotation = mongoose.model('Quotation', quotationSchema);
