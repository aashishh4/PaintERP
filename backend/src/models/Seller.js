import mongoose from 'mongoose';
import { SELLER_TYPES } from '../constants/roles.js';

const sellerSchema = new mongoose.Schema(
  {
    businessName: {
      type: String,
      required: [true, 'Business name is required'],
      trim: true
    },
    tradeName: {
      type: String,
      trim: true
    },
    sellerType: {
      type: String,
      enum: Object.values(SELLER_TYPES),
      required: [true, 'Seller type is required']
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      index: true
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true
    },
    stateCode: {
      type: String,
      required: [true, 'State code is required (e.g. 27 for Maharashtra)']
    },
    stateName: {
      type: String,
      required: [true, 'State name is required']
    },
    address: {
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      district: { type: String, default: '' },
      state: { type: String, default: '' },
      pincode: { type: String, default: '' }
    },
    contact: {
      email: { type: String, trim: true, lowercase: true },
      phone: { type: String, trim: true },
      alternatePhone: { type: String, trim: true },
      website: { type: String, trim: true }
    },
    bankDetails: {
      accountName: { type: String, default: '' },
      accountNumber: { type: String, default: '' },
      ifsc: { type: String, uppercase: true, default: '' },
      bankName: { type: String, default: '' },
      branch: { type: String, default: '' },
      upiId: { type: String, default: '' }
    },
    invoiceSettings: {
      prefix: { type: String, default: 'INV' },
      financialYear: { type: String, default: '26-27' },
      currentSequence: { type: Number, default: 0 },
      termsAndConditions: {
        type: String,
        default: '1. Goods once sold will not be taken back.\n2. Subject to local jurisdiction.\n3. Payment due within 30 days.'
      }
    },
    activeFinancialYear: {
      type: String,
      default: '26-27'
    },
    financialYears: [
      {
        year: { type: String, required: true },
        startDate: { type: Date, required: true },
        endDate: { type: Date, required: true },
        isClosed: { type: Boolean, default: false },
        isLocked: { type: Boolean, default: false }
      }
    ],
    settings: {
      currency: { type: String, default: 'INR' },
      timeZone: { type: String, default: 'Asia/Kolkata' },
      allowNegativeStock: { type: Boolean, default: false },
      autoVoucherNumbering: { type: Boolean, default: true }
    },
    parentDistributorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null,
      index: true
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
      default: 'ACTIVE'
    }
  },
  {
    timestamps: true
  }
);

sellerSchema.index({ businessName: 1, sellerType: 1 });

export const Seller = mongoose.model('Seller', sellerSchema);
