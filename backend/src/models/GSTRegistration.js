import mongoose from 'mongoose';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const gstRegistrationSchema = new mongoose.Schema(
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
    legalName: {
      type: String,
      required: [true, 'Legal name is required'],
      trim: true
    },
    tradeName: {
      type: String,
      trim: true,
      default: ''
    },
    stateCode: {
      type: String,
      required: [true, 'State code is required'],
      trim: true,
      match: [/^[0-9]{2}$/, 'State code must be 2 digits']
    },
    stateName: {
      type: String,
      trim: true,
      default: ''
    },
    registrationType: {
      type: String,
      enum: ['REGULAR', 'COMPOSITION', 'UNREGISTERED', 'ISD', 'CASUAL', 'SEZ'],
      default: 'REGULAR'
    },
    filingFrequency: {
      type: String,
      enum: ['MONTHLY', 'QRMP'],
      default: 'MONTHLY'
    },
    gspUsername: {
      type: String,
      trim: true,
      default: ''
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED', 'CANCELLED', 'PENDING_VERIFICATION'],
      default: 'ACTIVE'
    },
    verifiedAt: {
      type: Date,
      default: null
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

gstRegistrationSchema.index({ sellerId: 1, gstin: 1 }, { unique: true });
gstRegistrationSchema.index({ gstin: 1 });
gstRegistrationSchema.index({ sellerId: 1, status: 1 });

export const GSTRegistration = mongoose.model('GSTRegistration', gstRegistrationSchema);
