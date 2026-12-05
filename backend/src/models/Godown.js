import mongoose from 'mongoose';

const godownSchema = new mongoose.Schema(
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
      default: null,
      index: true
    },
    name: {
      type: String,
      required: [true, 'Godown name is required'],
      trim: true
    },
    code: {
      type: String,
      required: [true, 'Godown code is required'],
      uppercase: true,
      trim: true
    },
    address: {
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      pincode: { type: String, default: '' }
    },
    capacity: {
      type: Number,
      default: 10000
    },
    isDefault: {
      type: Boolean,
      default: false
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

godownSchema.index({ sellerId: 1, code: 1 }, { unique: true });
godownSchema.index({ sellerId: 1, isDefault: 1 });

export const Godown = mongoose.model('Godown', godownSchema);
