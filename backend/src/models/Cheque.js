import mongoose from 'mongoose';

const chequeSchema = new mongoose.Schema(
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
    chequeNumber: {
      type: String,
      required: true,
      trim: true
    },
    bankAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BankAccount',
      required: true,
      index: true
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      default: null,
      index: true
    },
    partyName: {
      type: String,
      required: true
    },
    chequeDate: {
      type: Date,
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01
    },
    direction: {
      type: String,
      enum: ['RECEIVED', 'ISSUED'],
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ['PENDING', 'CLEARED', 'BOUNCED', 'CANCELLED'],
      default: 'PENDING',
      index: true
    },
    clearingDate: {
      type: Date,
      default: null
    },
    bounceReason: {
      type: String,
      default: ''
    },
    voucherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null
    },
    remarks: {
      type: String,
      default: ''
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

chequeSchema.index({ sellerId: 1, bankAccountId: 1, chequeNumber: 1 });

export const Cheque = mongoose.model('Cheque', chequeSchema);
