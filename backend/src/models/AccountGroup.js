import mongoose from 'mongoose';

const accountGroupSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    name: {
      type: String,
      required: [true, 'Account group name is required'],
      trim: true
    },
    parentGroup: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountGroup',
      default: null,
      index: true
    },
    nature: {
      type: String,
      enum: ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'],
      required: true
    },
    affectsGrossProfit: {
      type: Boolean,
      default: false
    },
    isDefault: {
      type: Boolean,
      default: false
    },
    code: {
      type: String,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

accountGroupSchema.index({ sellerId: 1, name: 1 }, { unique: true });
accountGroupSchema.index({ sellerId: 1, nature: 1 });

export const AccountGroup = mongoose.model('AccountGroup', accountGroupSchema);
