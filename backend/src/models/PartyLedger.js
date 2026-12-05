import mongoose from 'mongoose';

const partyLedgerSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
      index: true
    },
    date: {
      type: Date,
      default: Date.now
    },
    entryType: {
      type: String,
      enum: [
        'INVOICE',
        'PAYMENT',
        'PAYMENT_REVERSAL',
        'PURCHASE',
        'CREDIT_NOTE',
        'DEBIT_NOTE',
        'OPENING_BALANCE',
        'EXPENSE',
        'EXPENSE_REVERSAL',
        'SALES_RETURN_REVERSAL',
        'PURCHASE_RETURN_REVERSAL'
      ],
      required: true
    },
    referenceNumber: {
      type: String,
      required: true
    },
    description: {
      type: String,
      required: true
    },
    debit: {
      type: Number,
      default: 0
    },
    credit: {
      type: Number,
      default: 0
    },
    runningBalance: {
      type: Number,
      default: 0
    }
  },
  {
    timestamps: true
  }
);

partyLedgerSchema.index({ sellerId: 1, partyId: 1, date: -1 });

export const PartyLedger = mongoose.model('PartyLedger', partyLedgerSchema);
