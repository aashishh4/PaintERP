import mongoose from 'mongoose';

const accountLedgerSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountGroup',
      required: [true, 'Account group reference is required'],
      index: true
    },
    name: {
      type: String,
      required: [true, 'Ledger name is required'],
      trim: true
    },
    code: {
      type: String,
      trim: true
    },
    openingBalance: {
      type: Number,
      default: 0
    },
    openingBalanceType: {
      type: String,
      enum: ['DR', 'CR'],
      default: 'DR'
    },
    currentBalance: {
      type: Number,
      default: 0
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      default: null,
      index: true
    },
    bankDetails: {
      accountNumber: { type: String, default: '' },
      ifsc: { type: String, uppercase: true, default: '' },
      bankName: { type: String, default: '' },
      branch: { type: String, default: '' },
      upiId: { type: String, default: '' }
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE'
    },
    isDefault: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

accountLedgerSchema.index({ sellerId: 1, name: 1 }, { unique: true });
accountLedgerSchema.index({ sellerId: 1, groupId: 1 });

export const AccountLedger = mongoose.model('AccountLedger', accountLedgerSchema);
