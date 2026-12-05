import mongoose from 'mongoose';

const bankAccountSchema = new mongoose.Schema(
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
    accountName: {
      type: String,
      required: true,
      trim: true
    },
    bankName: {
      type: String,
      required: true,
      trim: true
    },
    accountNumber: {
      type: String,
      required: true,
      trim: true
    },
    ifscCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    branchName: {
      type: String,
      trim: true,
      default: ''
    },
    accountType: {
      type: String,
      enum: ['CURRENT', 'SAVINGS', 'OD', 'CC'],
      default: 'CURRENT'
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
    ledgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountLedger',
      default: null
    },
    upiId: {
      type: String,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

bankAccountSchema.index({ sellerId: 1, accountNumber: 1 }, { unique: true });

export const BankAccount = mongoose.model('BankAccount', bankAccountSchema);
