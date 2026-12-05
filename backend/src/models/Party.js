import mongoose from 'mongoose';

export const PARTY_TYPES = {
  CUSTOMER: 'CUSTOMER',
  DEALER: 'DEALER',
  DISTRIBUTOR: 'DISTRIBUTOR',
  SUPPLIER: 'SUPPLIER',
  CONTRACTOR: 'CONTRACTOR',
  RETAILER: 'RETAILER',
  PAINT_SHOP: 'PAINT_SHOP',
  PAINTER: 'PAINTER',
  OTHER: 'OTHER'
};

export const CREDIT_STATUS = {
  ACTIVE: 'ACTIVE',
  ON_HOLD: 'ON_HOLD',
  BLOCKED: 'BLOCKED'
};

const partySchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    name: {
      type: String,
      required: [true, 'Party name is required'],
      trim: true
    },
    tradeName: {
      type: String,
      trim: true
    },
    partyType: {
      type: String,
      enum: Object.values(PARTY_TYPES),
      default: PARTY_TYPES.CUSTOMER,
      required: true
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true
    },
    stateCode: {
      type: String,
      required: true,
      default: '27'
    },
    stateName: {
      type: String,
      required: true,
      default: 'Maharashtra'
    },
    phone: {
      type: String,
      trim: true
    },
    email: {
      type: String,
      trim: true,
      lowercase: true
    },
    address: {
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      pincode: { type: String, default: '' }
    },
    creditLimit: {
      type: Number,
      default: 0,
      min: 0
    },
    creditPeriodDays: {
      type: Number,
      default: 30,
      min: 0
    },
    creditStatus: {
      type: String,
      enum: ['ACTIVE', 'ON_HOLD', 'BLOCKED'],
      default: 'ACTIVE'
    },
    creditStatusReason: {
      type: String,
      default: '',
      trim: true
    },
    creditHistory: [
      {
        previousLimit: {
          type: Number,
          default: 0
        },
        newLimit: {
          type: Number,
          default: 0
        },
        previousPeriodDays: {
          type: Number,
          default: 30
        },
        newPeriodDays: {
          type: Number,
          default: 30
        },
        previousStatus: {
          type: String,
          enum: ['ACTIVE', 'ON_HOLD', 'BLOCKED'],
          default: 'ACTIVE'
        },
        newStatus: {
          type: String,
          enum: ['ACTIVE', 'ON_HOLD', 'BLOCKED'],
          default: 'ACTIVE'
        },
        reason: {
          type: String,
          required: true,
          trim: true
        },
        updatedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          default: null
        },
        updatedAt: {
          type: Date,
          default: Date.now
        }
      }
    ],
    outstandingBalance: {
      type: Number,
      default: 0
    },
    currentBalance: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE'
    },
    linkedSellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null
    }
  },
  {
    timestamps: true
  }
);

partySchema.index({ sellerId: 1, name: 1 });
partySchema.index({ sellerId: 1, partyType: 1 });
partySchema.index({ sellerId: 1, partyType: 1, creditStatus: 1 });
partySchema.index({ sellerId: 1, gstin: 1 });
partySchema.index(
  { sellerId: 1, linkedSellerId: 1 },
  {
    unique: true,
    partialFilterExpression: { linkedSellerId: { $type: 'objectId' } }
  }
);

export const Party = mongoose.model('Party', partySchema);
