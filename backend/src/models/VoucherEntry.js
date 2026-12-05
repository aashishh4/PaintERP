import mongoose from 'mongoose';

const voucherEntrySchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    voucherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      required: true,
      index: true
    },
    ledgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountLedger',
      required: [true, 'Account ledger reference is required'],
      index: true
    },
    entryType: {
      type: String,
      enum: ['DR', 'CR'],
      required: [true, 'Entry type must be DR or CR']
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: 0.01
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      default: null,
      index: true
    },
    narration: {
      type: String,
      default: '',
      trim: true
    }
  },
  {
    timestamps: true
  }
);

voucherEntrySchema.index({ sellerId: 1, voucherId: 1 });
voucherEntrySchema.index({ sellerId: 1, ledgerId: 1 });
voucherEntrySchema.index({ sellerId: 1, partyId: 1 });

export const VoucherEntry = mongoose.model('VoucherEntry', voucherEntrySchema);
