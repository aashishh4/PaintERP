import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: [true, 'Seller reference is required'],
      index: true
    },
    name: {
      type: String,
      required: [true, 'Branch name is required'],
      trim: true
    },
    code: {
      type: String,
      required: [true, 'Branch code is required'],
      uppercase: true,
      trim: true
    },
    isHeadOffice: {
      type: Boolean,
      default: false
    },
    gstin: {
      type: String,
      uppercase: true,
      trim: true
    },
    stateCode: {
      type: String,
      trim: true
    },
    stateName: {
      type: String,
      trim: true
    },
    address: {
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      district: { type: String, default: '' },
      state: { type: String, default: '' },
      pincode: { type: String, default: '' }
    },
    contact: {
      phone: { type: String, default: '' },
      email: { type: String, lowercase: true, trim: true, default: '' },
      managerName: { type: String, default: '' }
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE'
    }
  },
  {
    timestamps: true
  }
);

// Unique branch code per seller
branchSchema.index({ sellerId: 1, code: 1 }, { unique: true });
branchSchema.index({ sellerId: 1, isHeadOffice: 1 });

export const Branch = mongoose.model('Branch', branchSchema);
