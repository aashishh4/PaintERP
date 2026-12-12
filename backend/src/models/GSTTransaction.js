import mongoose from 'mongoose';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const gstTransactionSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: [true, 'Seller ID is required for tenant isolation'],
      index: true
    },
    gstin: {
      type: String,
      required: [true, 'GSTIN is required'],
      trim: true,
      uppercase: true,
      match: [GSTIN_REGEX, 'Invalid 15-character GSTIN format']
    },
    transactionType: {
      type: String,
      enum: [
        'OUTWARD_B2B',
        'OUTWARD_B2CL',
        'OUTWARD_B2CS',
        'CREDIT_NOTE',
        'DEBIT_NOTE',
        'INWARD_PURCHASE',
        'PURCHASE_RETURN'
      ],
      required: true
    },
    sourceModel: {
      type: String,
      enum: ['Invoice', 'SalesReturn', 'Purchase', 'PurchaseReturn'],
      required: true
    },
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    documentNumber: {
      type: String,
      required: true,
      trim: true
    },
    documentDate: {
      type: Date,
      required: true
    },
    counterpartyGstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    counterpartyName: {
      type: String,
      trim: true,
      default: ''
    },
    placeOfSupply: {
      type: String,
      required: true,
      trim: true
    },
    returnPeriod: {
      type: String,
      required: true,
      trim: true,
      match: [/^(0[1-9]|1[0-2])[0-9]{4}$/, 'Return period must be in MMYYYY format']
    },
    taxableValue: {
      type: Number,
      required: true
    },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    cess: { type: Number, default: 0 },
    totalValue: {
      type: Number,
      required: true
    },
    itcEligible: {
      type: Boolean,
      default: true
    },
    gstReturnId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GSTReturn',
      default: null
    }
  },
  {
    timestamps: true
  }
);

gstTransactionSchema.index(
  { sellerId: 1, sourceModel: 1, sourceId: 1 },
  { unique: true }
);
gstTransactionSchema.index({ sellerId: 1, gstin: 1, returnPeriod: 1 });

export const GSTTransaction = mongoose.model('GSTTransaction', gstTransactionSchema);
